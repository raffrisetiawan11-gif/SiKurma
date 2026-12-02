import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileDown,
  Lock,
  Pencil,
  Plus,
  Printer,
  Save,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  AssessmentColumn,
  AssessmentType,
  DatabaseState,
  UserAccount,
} from '../types/curriculum.ts';
import {
  calculateStudentSubjectSummary,
  exportToCSV,
  formatNipLabel,
  formatPrintDateDMY,
} from '../utils/calculations.ts';
import { exportGradebookPDF } from '../utils/gradebookPrintPdf.ts';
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
}: GradebookViewProps) {
  const allowedSubjects = useMemo(() => {
    if (currentUser?.role === 'guru') {
      return db.subjects.filter((s) => currentUser.subjectIds.includes(s.id));
    }
    return db.subjects;
  }, [currentUser, db.subjects]);

  useEffect(() => {
    if (
      currentUser?.role === 'guru' &&
      allowedSubjects.length > 0 &&
      !allowedSubjects.some((s) => s.id === selectedSubjectId)
    ) {
      onChangeSubject(allowedSubjects[0].id);
    }
  }, [allowedSubjects, currentUser, onChangeSubject, selectedSubjectId]);

  const currentClass = db.classes.find((c) => c.id === selectedClassId);
  const currentSubject = allowedSubjects.find((s) => s.id === selectedSubjectId);

  const classStudents = useMemo(
    () => db.students.filter((s) => s.classId === selectedClassId),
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

  // Sync draft state when class, subject, or db.grades changes
  useEffect(() => {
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
    setHasUnsavedChanges(false);
  }, [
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

  // Paste from Excel modal
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteTargetColId, setPasteTargetColId] = useState('');
  const [pasteText, setPasteText] = useState('');

  const isSubmitted =
    currentSubject?.submittedClassIds.includes(selectedClassId) ?? false;

  const handleScoreChange = (
    studentId: string,
    assessmentId: string,
    raw: string,
  ) => {
    if (raw !== '' && !/^\d{0,3}(\.\d?)?$/.test(raw)) return;
    if (raw !== '' && Number(raw) > 100) return;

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

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveGrades(
        selectedClassId,
        selectedSubjectId,
        parsedRecordsForSave(),
      );
      setHasUnsavedChanges(false);
    } finally {
      setSaving(false);
    }
  };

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

  const handleApplyPaste = () => {
    if (!pasteTargetColId) return;
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim().replace(',', '.'));

    setDraftScores((prev) => {
      const next = { ...prev };
      classStudents.forEach((stu, idx) => {
        if (idx >= lines.length) return;
        const valStr = lines[idx];
        if (valStr === '' || valStr === '-') {
          next[stu.id] = { ...(next[stu.id] ?? {}), [pasteTargetColId]: '' };
          return;
        }
        const num = Number(valStr);
        if (!Number.isNaN(num)) {
          const clamped = Math.max(0, Math.min(100, Math.round(num * 10) / 10));
          next[stu.id] = {
            ...(next[stu.id] ?? {}),
            [pasteTargetColId]: String(clamped),
          };
        }
      });
      return next;
    });
    setHasUnsavedChanges(true);
    setPasteModalOpen(false);
    setPasteText('');
  };

  // Compute live summaries from draftScores
  const liveSummaries = useMemo(() => {
    if (!currentSubject) return [];
    return classStudents.map((stu) => {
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
      'Sumatif Akhir',
      'Nilai Murni',
      'Nilai Katrol',
      'Nilai Akhir',
      'Status KKTP',
      'Deskripsi Capaian Kompetensi',
    ];

    const rows = liveSummaries.map(({ student, summary }, idx) => {
      const stuDraft = draftScores[student.id] ?? {};
      return [
        idx + 1,
        student.nis,
        student.nisn,
        student.nama,
        student.jenisKelamin,
        ...classAssessments.map((a) => stuDraft[a.id] ?? ''),
        summary.avgFormatif ?? '',
        summary.avgSumatifLM ?? '',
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

  if (currentUser?.role === 'guru' && allowedSubjects.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
        <p className="text-sm font-medium text-slate-900">
          Belum Ada Mata Pelajaran yang Ditugaskan
        </p>
        <p className="text-xs text-slate-500">
          Hubungi Urusan Kurikulum agar mata pelajaran Anda ditambahkan pada akun @{currentUser.username} di menu Master Data → Akun Guru.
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

  const handleExportPDF = () => {
    if (!currentClass || !currentSubject) return;
    exportGradebookPDF({
      config: db.config,
      classroom: currentClass,
      subject: currentSubject,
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

  const handlePrintGradebook = () => {
    let didPrint = false;
    const onBeforePrint = () => {
      didPrint = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });
    window.print();
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!didPrint && window.self !== window.top) {
        handleExportPDF();
      }
    }, 350);
  };

  return (
    <div className="space-y-6">
      {/* Print-only Header */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-3 mb-4">
        <h2 className="text-base font-bold text-slate-900">
          DAFTAR NILAI FORMATIF &amp; SUMATIF KURIKULUM MERDEKA
        </h2>
        <p className="text-xs text-slate-700 mt-1">
          {db.config.namaSekolah} · Tahun Ajaran {db.config.tahunAjaran} · Semester{' '}
          {db.config.semester} · Kelas {currentClass.nama} · Mata Pelajaran:{' '}
          {currentSubject.nama}
        </p>
      </div>

      {/* Header & Actions */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Input Nilai Formatif & Sumatif
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Guru pengampu tinggal mengisi nilai berdasarkan daftar siswa resmi per kelas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenNewAssessment}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Asesmen</span>
          </button>

          {orderedCols.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPasteTargetColId(orderedCols[0].id);
                setPasteModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>Tempel Excel</span>
            </button>
          )}

          <button
            type="button"
            onClick={handlePrintGradebook}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak</span>
          </button>

          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4" />
            <span>Unduh PDF</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor CSV</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !hasUnsavedChanges}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              hasUnsavedChanges
                ? 'bg-teal-700 text-white hover:bg-teal-800'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Nilai'}</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              if (hasUnsavedChanges) {
                await handleSave();
              }
              await onToggleSubmit(
                selectedSubjectId,
                selectedClassId,
                !isSubmitted,
              );
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              isSubmitted
                ? 'bg-white border-teal-600 text-teal-700 hover:bg-teal-50'
                : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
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
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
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
              onChange={(e) => onChangeClass(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {db.classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  Kelas {cls.nama} ({cls.fase})
                </option>
              ))}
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
              onChange={(e) => onChangeSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {allowedSubjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.nama} — {sub.guruPengampu}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
          <span>
            KKTP: <strong className="text-slate-900">{currentSubject.kktp}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Bobot: F {currentSubject.bobotFormatif}% / LM{' '}
            {currentSubject.bobotSumatifLM}% / SAS{' '}
            {currentSubject.bobotSumatifAkhir}%
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Rata Kelas:{' '}
            <strong className="font-mono text-slate-900">
              {classStats.avg !== null ? classStats.avg.toFixed(1) : '—'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Tuntas: <strong className="text-teal-700">{classStats.tuntas}/{classStudents.length}</strong>
          </span>
          <label className="inline-flex items-center gap-1.5 ml-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showDeskripsi}
              onChange={(e) => setShowDeskripsi(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Tampilkan Deskripsi TP</span>
          </label>
        </div>
      </div>

      {/* Spreadsheet Gradebook (Interactive Screen) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print:hidden">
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
                    className="py-2 px-4 border-r border-slate-200 sticky left-0 z-20 bg-slate-100"
                  >
                    Data Siswa · Kelas {currentClass.nama}
                  </th>
                  {formatifCols.length > 0 && (
                    <th
                      colSpan={formatifCols.length}
                      className="py-2 px-3 text-center border-r border-slate-200 text-teal-800 bg-teal-50/60"
                    >
                      Asesmen Formatif ({currentSubject.bobotFormatif}%)
                    </th>
                  )}
                  {sumatifLmCols.length > 0 && (
                    <th
                      colSpan={sumatifLmCols.length}
                      className="py-2 px-3 text-center border-r border-slate-200 text-slate-800 bg-slate-100"
                    >
                      Sumatif Lingkup Materi ({currentSubject.bobotSumatifLM}%)
                    </th>
                  )}
                  {sumatifTengahCols.length > 0 && (
                    <th
                      colSpan={sumatifTengahCols.length}
                      className="py-2 px-3 text-center border-r border-slate-200 text-amber-900 bg-amber-50/70"
                    >
                      Tengah Semester (PTS / STS)
                    </th>
                  )}
                  {sumatifAkhirCols.length > 0 && (
                    <th
                      colSpan={sumatifAkhirCols.length}
                      className="py-2 px-3 text-center border-r border-slate-200 text-slate-800 bg-slate-200/60"
                    >
                      Sumatif Akhir ({currentSubject.bobotSumatifAkhir}%)
                    </th>
                  )}
                  {orderedCols.length === 0 && (
                    <th className="py-2 px-4 text-center border-r border-slate-200 text-slate-500">
                      Belum ada kolom asesmen
                    </th>
                  )}
                  <th
                    colSpan={classStats.hasKatrol ? 6 : 5}
                    className="py-2 px-4 text-center bg-slate-100"
                  >
                    Rekap & Capaian Kurikulum Merdeka
                  </th>
                  {showDeskripsi && (
                    <th className="py-2 px-4 bg-slate-100 border-l border-slate-200 min-w-[260px]">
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
                {liveSummaries.map(({ student, summary }, rowIdx) => {
                  const stuDraft = draftScores[student.id] ?? {};
                  const avgSumatifCombined =
                    summary.avgSumatifLM !== null &&
                    summary.avgSumatifAkhir !== null
                      ? Math.round(
                          ((summary.avgSumatifLM + summary.avgSumatifAkhir) /
                            2) *
                            10,
                        ) / 10
                      : summary.avgSumatifLM ?? summary.avgSumatifAkhir;

                  return (
                    <tr
                      key={student.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-2 px-3 text-center font-mono text-xs text-slate-500 sticky left-0 z-10 bg-white border-r border-slate-200 tabular-nums">
                        {rowIdx + 1}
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

      {/* Print-only Clean Table (no inputs, no sticky clipping) */}
      {classStudents.length > 0 && (
        <div className="hidden print:block">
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
              {liveSummaries.map(({ student, summary }, rowIdx) => {
                const stuDraft = draftScores[student.id] ?? {};
                const avgSumatifCombined =
                  summary.avgSumatifLM !== null &&
                  summary.avgSumatifAkhir !== null
                    ? Math.round(
                        ((summary.avgSumatifLM + summary.avgSumatifAkhir) / 2) *
                          10,
                      ) / 10
                    : summary.avgSumatifLM ?? summary.avgSumatifAkhir;

                return (
                  <tr key={student.id}>
                    <td className="border border-slate-400 py-1 px-1.5 text-center font-mono tabular-nums">
                      {rowIdx + 1}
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
      )}

      {/* Print-only Signature Footer */}
      <div className="hidden print:grid grid-cols-2 gap-12 pt-8 text-xs text-slate-800">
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
          <p className="font-semibold underline">{currentSubject.guruPengampu}</p>
          <p className="text-[11px] font-mono mt-0.5">
            {formatNipLabel(currentSubject.nipGuru)}
          </p>
        </div>
      </div>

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

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setAssessmentModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              {editingAssessment ? 'Simpan Perubahan' : 'Tambahkan Kolom'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Paste from Excel Modal */}
      <Modal
        open={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        title="Tempel Nilai dari Excel"
        subtitle={`Salin 1 kolom nilai dari Excel lalu tempel di bawah (urutan sesuai ${classStudents.length} siswa di Kelas ${currentClass.nama})`}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Kolom Asesmen Tujuan
            </label>
            <select
              value={pasteTargetColId}
              onChange={(e) => setPasteTargetColId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {orderedCols.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.nama} ({JENIS_LABEL[col.jenis]})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tempel Daftar Nilai (1 baris = 1 siswa)
            </label>
            <textarea
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'85\n90\n78\n82'}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setPasteModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleApplyPaste}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Terapkan ke Tabel
            </button>
          </div>
        </div>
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
    </div>
  );
}
