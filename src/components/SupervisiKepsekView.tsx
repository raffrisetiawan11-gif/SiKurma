import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  Image as ImageIcon,
  MessageSquareText,
  NotebookPen,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  AssessmentColumn,
  AssessmentType,
  DatabaseState,
  SupervisionReview,
  SupervisionStatus,
  SupervisionTargetType,
  TeacherJournalEntry,
  UserAccount,
} from '../types/curriculum.ts';
import { buildSupervisionReviewId } from '../services/firestoreSync.ts';
import { calculateStudentSubjectSummary } from '../utils/calculations.ts';
import { getStudentsForClass } from '../utils/studentOrder.ts';
import { resolveTeacherForClassSubject } from '../utils/teachingAssignments.ts';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

export interface SupervisionSavePayload {
  targetType: SupervisionTargetType;
  targetId: string;
  classId: string;
  subjectId: string;
  guruUid?: string;
  guruNama?: string;
  status: SupervisionStatus;
  catatan: string;
}

interface SupervisiKepsekViewProps {
  db: DatabaseState;
  currentUser: UserAccount;
  onSaveReview: (payload: SupervisionSavePayload) => Promise<void>;
  onDeleteReview: (reviewId: string) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

type ReviewFilter = 'ALL' | 'menunggu' | 'disetujui' | 'revisi';
type SetorFilter = 'ALL' | 'submitted' | 'draft';
type SupervisiTab = 'jurnal' | 'nilai';

interface GradebookSummaryRow {
  pairId: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  kktp: number;
  teacherName: string;
  teacherNip: string;
  isSubmitted: boolean;
  assessments: AssessmentColumn[];
  studentCount: number;
  filledStudents: number;
  classAvg: number | null;
  tuntasCount: number;
  review?: SupervisionReview;
}

interface ReviewModalState {
  targetType: SupervisionTargetType;
  targetId: string;
  classId: string;
  subjectId: string;
  guruUid?: string;
  guruNama: string;
  label: string;
  initialStatus: SupervisionStatus;
  initialCatatan: string;
}

function formatIndoDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '-';
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatTimestampIndo(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getReviewStatusText(review?: SupervisionReview) {
  if (!review) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        Menunggu Review
      </span>
    );
  }
  if (review.status === 'disetujui') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        Disetujui
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
      Perlu Revisi
    </span>
  );
}

const ASSESSMENT_ORDER: Record<AssessmentType, number> = {
  formatif: 1,
  sumatif_lm: 2,
  sumatif_tengah: 3,
  sumatif_akhir: 4,
};

export function SupervisiKepsekView({
  db,
  currentUser,
  onSaveReview,
  onDeleteReview,
}: SupervisiKepsekViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<SupervisiTab>('jurnal');

  const [filterReview, setFilterReview] = useState<ReviewFilter>('ALL');
  const [filterSetor, setFilterSetor] = useState<SetorFilter>('ALL');
  const [filterClassId, setFilterClassId] = useState<string>('ALL');
  const [filterSubjectId, setFilterSubjectId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [reviewModal, setReviewModal] = useState<ReviewModalState | null>(null);
  const [modalStatus, setModalStatus] = useState<SupervisionStatus>('revisi');
  const [modalCatatan, setModalCatatan] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingReview, setSavingReview] = useState(false);

  const [quickSavingId, setQuickSavingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [previewPhotoEntry, setPreviewPhotoEntry] =
    useState<TeacherJournalEntry | null>(null);
  const [inspectGradeRow, setInspectGradeRow] =
    useState<GradebookSummaryRow | null>(null);

  const classMap = useMemo(
    () => new Map(db.classes.map((c) => [c.id, c])),
    [db.classes],
  );
  const subjectMap = useMemo(
    () => new Map(db.subjects.map((s) => [s.id, s])),
    [db.subjects],
  );
  const reviewMap = useMemo(() => {
    const map = new Map<string, SupervisionReview>();
    for (const rv of db.supervisionReviews ?? []) {
      map.set(rv.id, rv);
    }
    return map;
  }, [db.supervisionReviews]);

  const journals = useMemo(() => db.journals ?? [], [db.journals]);

  const journalRows = useMemo(() => {
    return journals.map((entry) => ({
      entry,
      cls: classMap.get(entry.classId),
      sub: subjectMap.get(entry.subjectId),
      review: reviewMap.get(buildSupervisionReviewId('jurnal', entry.id)),
    }));
  }, [journals, classMap, subjectMap, reviewMap]);

  const gradebookRows = useMemo<GradebookSummaryRow[]>(() => {
    const rows: GradebookSummaryRow[] = [];
    for (const cls of db.classes) {
      const students = getStudentsForClass(db.students, cls.id);
      for (const sub of db.subjects) {
        const pairId = `${cls.id}__${sub.id}`;
        const teacher = resolveTeacherForClassSubject(db, sub, cls.id);
        const assessments = db.assessments
          .filter((a) => a.classId === cls.id && a.subjectId === sub.id)
          .sort((a, b) => ASSESSMENT_ORDER[a.jenis] - ASSESSMENT_ORDER[b.jenis]);

        let filledStudents = 0;
        let tuntasCount = 0;
        const akhirValues: number[] = [];

        for (const stu of students) {
          const rec = db.grades.find(
            (g) =>
              g.classId === cls.id &&
              g.subjectId === sub.id &&
              g.studentId === stu.id,
          );
          const summary = calculateStudentSubjectSummary(
            stu,
            sub,
            assessments,
            rec,
          );
          if (summary.filledCount > 0 || summary.nilaiAkhir !== null) {
            filledStudents += 1;
          }
          if (summary.nilaiAkhir !== null) {
            akhirValues.push(summary.nilaiAkhir);
          }
          if (summary.tuntasKKTP === true) {
            tuntasCount += 1;
          }
        }

        const classAvg =
          akhirValues.length > 0
            ? Math.round(
                (akhirValues.reduce((acc, v) => acc + v, 0) /
                  akhirValues.length) *
                  10,
              ) / 10
            : null;

        rows.push({
          pairId,
          classId: cls.id,
          className: cls.nama,
          subjectId: sub.id,
          subjectName: sub.nama,
          kktp: sub.kktp,
          teacherName: teacher.nama || sub.guruPengampu || '-',
          teacherNip: teacher.nip || sub.nipGuru || '',
          isSubmitted: sub.submittedClassIds.includes(cls.id),
          assessments,
          studentCount: students.length,
          filledStudents,
          classAvg,
          tuntasCount,
          review: reviewMap.get(buildSupervisionReviewId('nilai', pairId)),
        });
      }
    }
    return rows;
  }, [db, reviewMap]);

  const journalStats = useMemo(() => {
    let disetujui = 0;
    let revisi = 0;
    let menunggu = 0;
    for (const row of journalRows) {
      if (!row.review) menunggu += 1;
      else if (row.review.status === 'disetujui') disetujui += 1;
      else revisi += 1;
    }
    return { total: journalRows.length, menunggu, disetujui, revisi };
  }, [journalRows]);

  const gradeStats = useMemo(() => {
    let submitted = 0;
    let disetujui = 0;
    let revisi = 0;
    for (const row of gradebookRows) {
      if (row.isSubmitted) submitted += 1;
      if (row.review?.status === 'disetujui') disetujui += 1;
      else if (row.review?.status === 'revisi') revisi += 1;
    }
    return { total: gradebookRows.length, submitted, disetujui, revisi };
  }, [gradebookRows]);

  const filteredJournalRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return journalRows.filter(({ entry, cls, sub, review }) => {
      if (filterClassId !== 'ALL' && entry.classId !== filterClassId) return false;
      if (filterSubjectId !== 'ALL' && entry.subjectId !== filterSubjectId)
        return false;
      if (filterReview === 'menunggu' && review) return false;
      if (filterReview === 'disetujui' && review?.status !== 'disetujui')
        return false;
      if (filterReview === 'revisi' && review?.status !== 'revisi') return false;
      if (q) {
        const hay = `${entry.guruNama} ${entry.materi} ${entry.tp} ${entry.kegiatanPembelajaran} ${cls?.nama ?? ''} ${sub?.nama ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    journalRows,
    filterClassId,
    filterSubjectId,
    filterReview,
    searchQuery,
  ]);

  const filteredGradebookRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return gradebookRows.filter((row) => {
      if (filterClassId !== 'ALL' && row.classId !== filterClassId) return false;
      if (filterSubjectId !== 'ALL' && row.subjectId !== filterSubjectId)
        return false;
      if (filterSetor === 'submitted' && !row.isSubmitted) return false;
      if (filterSetor === 'draft' && row.isSubmitted) return false;
      if (filterReview === 'menunggu' && row.review) return false;
      if (filterReview === 'disetujui' && row.review?.status !== 'disetujui')
        return false;
      if (filterReview === 'revisi' && row.review?.status !== 'revisi')
        return false;
      if (q) {
        const hay = `${row.teacherName} ${row.subjectName} ${row.className}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    gradebookRows,
    filterClassId,
    filterSubjectId,
    filterSetor,
    filterReview,
    searchQuery,
  ]);

  const inspectDetail = useMemo(() => {
    if (!inspectGradeRow) return [];
    const sub = subjectMap.get(inspectGradeRow.subjectId);
    if (!sub) return [];
    const students = getStudentsForClass(db.students, inspectGradeRow.classId);
    return students.map((stu, idx) => {
      const rec = db.grades.find(
        (g) =>
          g.classId === inspectGradeRow.classId &&
          g.subjectId === inspectGradeRow.subjectId &&
          g.studentId === stu.id,
      );
      const summary = calculateStudentSubjectSummary(
        stu,
        sub,
        inspectGradeRow.assessments,
        rec,
      );
      return {
        no: stu.noAbsen ?? idx + 1,
        student: stu,
        record: rec,
        summary,
      };
    });
  }, [inspectGradeRow, db.students, db.grades, subjectMap]);

  const openReviewModal = (state: ReviewModalState) => {
    setReviewModal(state);
    setModalStatus(state.initialStatus);
    setModalCatatan(state.initialCatatan);
    setModalError(null);
  };

  const handleQuickApprove = async (payload: {
    targetType: SupervisionTargetType;
    targetId: string;
    classId: string;
    subjectId: string;
    guruUid?: string;
    guruNama?: string;
  }) => {
    const key = buildSupervisionReviewId(payload.targetType, payload.targetId);
    setQuickSavingId(key);
    try {
      await onSaveReview({
        ...payload,
        status: 'disetujui',
        catatan: '',
      });
    } finally {
      setQuickSavingId(null);
    }
  };

  const handleSubmitReviewModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    const cleanNote = modalCatatan.trim();
    if (modalStatus === 'revisi' && !cleanNote) {
      setModalError(
        'Catatan revisi wajib diisi agar guru mengetahui bagian yang perlu diperbaiki.',
      );
      return;
    }
    setModalError(null);
    setSavingReview(true);
    try {
      await onSaveReview({
        targetType: reviewModal.targetType,
        targetId: reviewModal.targetId,
        classId: reviewModal.classId,
        subjectId: reviewModal.subjectId,
        guruUid: reviewModal.guruUid,
        guruNama: reviewModal.guruNama,
        status: modalStatus,
        catatan: cleanNote,
      });
      setReviewModal(null);
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : 'Gagal menyimpan hasil supervisi.',
      );
    } finally {
      setSavingReview(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteReview(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const hasFilters =
    filterReview !== 'ALL' ||
    filterSetor !== 'ALL' ||
    filterClassId !== 'ALL' ||
    filterSubjectId !== 'ALL' ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setFilterReview('ALL');
    setFilterSetor('ALL');
    setFilterClassId('ALL');
    setFilterSubjectId('ALL');
    setSearchQuery('');
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-teal-700 via-cyan-700 to-sky-700 text-white p-5 sm:p-6 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-52 h-52 rounded-full bg-white/10 blur-2xl"
        />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-white/20 border border-white/25 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5 text-white" />
              </span>
              <h1 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-white">
                Supervisi &amp; Persetujuan Kepala Sekolah
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-cyan-50/95 leading-relaxed">
              Periksa kelengkapan jurnal mengajar harian dan penilaian seluruh kelas secara baca-saja, lalu berikan status disetujui atau catatan revisi langsung kepada guru pengampu.
            </p>
            <p className="text-xs text-cyan-100 pt-0.5">
              {currentUser.nama}
              {currentUser.nip ? ` · NIP ${currentUser.nip}` : ''} ·{' '}
              {db.config.namaSekolah} · Sem. {db.config.semester}
            </p>
          </div>
        </div>
      </section>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Ringkasan Jurnal Mengajar
            </h2>
            <NotebookPen className="w-4 h-4 text-cyan-700 shrink-0" />
          </div>
          <div className="grid grid-cols-4 gap-2 mt-3 tabular-nums">
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
                {journalStats.total}
              </p>
              <p className="text-[11px] text-slate-500">Total</p>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-slate-600">
                {journalStats.menunggu}
              </p>
              <p className="text-[11px] text-slate-500">Menunggu</p>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-emerald-700">
                {journalStats.disetujui}
              </p>
              <p className="text-[11px] text-emerald-700">Disetujui</p>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-amber-700">
                {journalStats.revisi}
              </p>
              <p className="text-[11px] text-amber-700">Revisi</p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Ringkasan Penilaian (Kelas × Mapel)
            </h2>
            <BookOpenCheck className="w-4 h-4 text-sky-700 shrink-0" />
          </div>
          <div className="grid grid-cols-4 gap-2 mt-3 tabular-nums">
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
                {gradeStats.total}
              </p>
              <p className="text-[11px] text-slate-500">Total</p>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-sky-700">
                {gradeStats.submitted}
              </p>
              <p className="text-[11px] text-sky-700">Setor</p>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-emerald-700">
                {gradeStats.disetujui}
              </p>
              <p className="text-[11px] text-emerald-700">Disetujui</p>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-amber-700">
                {gradeStats.revisi}
              </p>
              <p className="text-[11px] text-amber-700">Revisi</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => setActiveSubTab('jurnal')}
              className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                activeSubTab === 'jurnal'
                  ? 'bg-white text-teal-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <NotebookPen className="w-4 h-4 shrink-0" />
              <span>Jurnal Mengajar</span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                ({journalStats.total})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('nilai')}
              className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                activeSubTab === 'nilai'
                  ? 'bg-white text-sky-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpenCheck className="w-4 h-4 shrink-0" />
              <span>Penilaian &amp; Nilai</span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                ({gradeStats.total})
              </span>
            </button>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Status Review
            </label>
            <select
              value={filterReview}
              onChange={(e) => setFilterReview(e.target.value as ReviewFilter)}
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="ALL">Semua Status</option>
              <option value="menunggu">Menunggu Review</option>
              <option value="disetujui">Disetujui</option>
              <option value="revisi">Perlu Revisi</option>
            </select>
          </div>

          {activeSubTab === 'nilai' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Status Setoran Nilai
              </label>
              <select
                value={filterSetor}
                onChange={(e) => setFilterSetor(e.target.value as SetorFilter)}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="ALL">Semua (Setor &amp; Draf)</option>
                <option value="submitted">Sudah Disetor</option>
                <option value="draft">Masih Draf</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Kelas
            </label>
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="ALL">Semua Kelas ({db.classes.length})</option>
              {db.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Kelas {c.nama}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Mata Pelajaran
            </label>
            <select
              value={filterSubjectId}
              onChange={(e) => setFilterSubjectId(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="ALL">Semua Mapel ({db.subjects.length})</option>
              {db.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama}
                </option>
              ))}
            </select>
          </div>

          <div className={activeSubTab === 'jurnal' ? 'lg:col-span-2' : ''}>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {activeSubTab === 'jurnal'
                ? 'Cari Guru / Materi / TP'
                : 'Cari Guru / Mapel / Kelas'}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ketik kata kunci..."
                className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Content Tab: Jurnal Mengajar */}
      {activeSubTab === 'jurnal' && (
        <div className="space-y-3">
          {filteredJournalRows.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center space-y-2">
              <p className="font-display text-base font-semibold text-slate-900">
                {journalRows.length === 0
                  ? 'Belum Ada Jurnal Mengajar Tercatat'
                  : 'Tidak Ada Jurnal yang Cocok dengan Filter'}
              </p>
              <p className="text-xs sm:text-sm text-slate-500">
                {journalRows.length === 0
                  ? 'Jurnal tatap muka yang diisi guru akan otomatis tampil di sini untuk diperiksa.'
                  : 'Ubah pilihan status, kelas, mapel, atau pencarian untuk melihat entri lain.'}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="grid grid-cols-1 gap-3 lg:hidden">
                {filteredJournalRows.map(({ entry, cls, sub, review }) => {
                  const revId = buildSupervisionReviewId('jurnal', entry.id);
                  const isBusy = quickSavingId === revId;
                  return (
                    <article
                      key={entry.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-semibold text-teal-800">
                            Kelas {cls?.nama ?? '-'} · {sub?.nama ?? '-'}
                          </p>
                          <h3 className="font-display text-sm font-bold text-slate-900 leading-snug">
                            {entry.materi}
                          </h3>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {formatIndoDate(entry.tanggal)}
                            {entry.jamKe ? ` · Jam ${entry.jamKe}` : ''} ·{' '}
                            {entry.guruNama}
                          </p>
                        </div>
                        {entry.fotoDataUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewPhotoEntry(entry)}
                            className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 shrink-0"
                            aria-label="Lihat foto kegiatan"
                          >
                            <img
                              src={entry.fotoDataUrl}
                              alt={`Dokumentasi ${entry.materi}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        )}
                      </div>

                      <div className="text-xs text-slate-700 space-y-1.5 border-t border-slate-100 pt-2.5">
                        <p>
                          <span className="font-semibold text-slate-800">TP:</span>{' '}
                          {entry.tp}
                        </p>
                        <p className="whitespace-pre-line text-slate-600 line-clamp-3">
                          {entry.kegiatanPembelajaran}
                        </p>
                        <p className="text-slate-500">
                          Kehadiran:{' '}
                          {entry.absentStudents.length === 0
                            ? 'Semua hadir'
                            : entry.absentStudents
                                .map((s) => `${s.nama} (${s.status})`)
                                .join(', ')}
                        </p>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 border border-slate-200/70">
                        <div className="flex items-center justify-between gap-2">
                          {getReviewStatusText(review)}
                          {review?.updatedAt && (
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {formatTimestampIndo(review.updatedAt)}
                            </span>
                          )}
                        </div>
                        {review?.catatan && (
                          <p className="text-xs text-slate-700 leading-relaxed">
                            <span className="font-semibold">Catatan:</span>{' '}
                            {review.catatan}
                          </p>
                        )}
                        {review?.reviewerNama && (
                          <p className="text-[11px] text-slate-500">
                            Oleh {review.reviewerNama}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleQuickApprove({
                              targetType: 'jurnal',
                              targetId: entry.id,
                              classId: entry.classId,
                              subjectId: entry.subjectId,
                              guruUid: entry.guruUid,
                              guruNama: entry.guruNama,
                            })
                          }
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{isBusy ? 'Menyimpan...' : 'Setujui'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openReviewModal({
                              targetType: 'jurnal',
                              targetId: entry.id,
                              classId: entry.classId,
                              subjectId: entry.subjectId,
                              guruUid: entry.guruUid,
                              guruNama: entry.guruNama,
                              label: `Jurnal ${cls?.nama ?? '-'} · ${sub?.nama ?? '-'} (${formatIndoDate(entry.tanggal)})`,
                              initialStatus: 'revisi',
                              initialCatatan: review?.catatan ?? '',
                            })
                          }
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl transition-colors"
                        >
                          <MessageSquareText className="w-4 h-4 shrink-0" />
                          <span>Minta Revisi</span>
                        </button>
                      </div>
                      {review && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              id: review.id,
                              label: `status review jurnal ${entry.materi} (${cls?.nama ?? '-'})`,
                            })
                          }
                          className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Status Review</span>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4 min-w-[140px]">Tanggal &amp; Jam</th>
                        <th className="py-3 px-4 min-w-[170px]">Kelas, Mapel &amp; Guru</th>
                        <th className="py-3 px-4 min-w-[260px]">Materi, TP &amp; Kegiatan</th>
                        <th className="py-3 px-4 min-w-[140px]">Kehadiran &amp; Foto</th>
                        <th className="py-3 px-4 min-w-[210px]">Status &amp; Catatan</th>
                        <th className="py-3 px-4 min-w-[200px] text-right">Tindakan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredJournalRows.map(({ entry, cls, sub, review }) => {
                        const revId = buildSupervisionReviewId('jurnal', entry.id);
                        const isBusy = quickSavingId === revId;
                        return (
                          <tr
                            key={entry.id}
                            className="hover:bg-slate-50/70 align-top"
                          >
                            <td className="py-3.5 px-4 tabular-nums">
                              <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-cyan-700 shrink-0" />
                                {formatIndoDate(entry.tanggal)}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {entry.jamKe ? `Jam ke-${entry.jamKe}` : 'Tatap muka'}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 space-y-0.5">
                              <p className="text-xs font-semibold text-slate-900">
                                Kelas {cls?.nama ?? '-'} · {sub?.nama ?? '-'}
                              </p>
                              <p className="text-xs text-slate-600">
                                {entry.guruNama}
                              </p>
                              {entry.guruNip && (
                                <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                                  NIP {entry.guruNip}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 space-y-1">
                              <p className="text-xs font-semibold text-slate-900">
                                {entry.materi}
                              </p>
                              <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                                <span className="font-medium text-cyan-800">TP:</span>{' '}
                                {entry.tp}
                              </p>
                              <p className="text-xs text-slate-500 whitespace-pre-line line-clamp-2">
                                {entry.kegiatanPembelajaran}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 space-y-2">
                              <p className="text-xs text-slate-700 tabular-nums">
                                {entry.absentStudents.length === 0
                                  ? 'Semua hadir'
                                  : `${entry.absentStudents.length} tidak hadir`}
                              </p>
                              {entry.absentStudents.length > 0 && (
                                <p className="text-[11px] text-slate-500 leading-snug">
                                  {entry.absentStudents
                                    .slice(0, 3)
                                    .map((s) => `${s.nama} (${s.status})`)
                                    .join(', ')}
                                  {entry.absentStudents.length > 3 ? '…' : ''}
                                </p>
                              )}
                              {entry.fotoDataUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewPhotoEntry(entry)}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-700 hover:text-cyan-900"
                                >
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  <span>Lihat Foto</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  Tanpa foto
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 space-y-1">
                              {getReviewStatusText(review)}
                              {review?.catatan && (
                                <p className="text-xs text-slate-700 leading-relaxed">
                                  {review.catatan}
                                </p>
                              )}
                              {review && (
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  {review.reviewerNama}
                                  {review.updatedAt
                                    ? ` · ${formatTimestampIndo(review.updatedAt)}`
                                    : ''}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickApprove({
                                      targetType: 'jurnal',
                                      targetId: entry.id,
                                      classId: entry.classId,
                                      subjectId: entry.subjectId,
                                      guruUid: entry.guruUid,
                                      guruNama: entry.guruNama,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{isBusy ? '...' : 'Setujui'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openReviewModal({
                                      targetType: 'jurnal',
                                      targetId: entry.id,
                                      classId: entry.classId,
                                      subjectId: entry.subjectId,
                                      guruUid: entry.guruUid,
                                      guruNama: entry.guruNama,
                                      label: `Jurnal ${cls?.nama ?? '-'} · ${sub?.nama ?? '-'} (${formatIndoDate(entry.tanggal)})`,
                                      initialStatus: 'revisi',
                                      initialCatatan: review?.catatan ?? '',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap"
                                >
                                  <MessageSquareText className="w-3.5 h-3.5" />
                                  <span>Revisi</span>
                                </button>
                                {review && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        id: review.id,
                                        label: `status review jurnal ${entry.materi} (${cls?.nama ?? '-'})`,
                                      })
                                    }
                                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                    title="Hapus status review"
                                    aria-label="Hapus status review"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Content Tab: Penilaian & Nilai */}
      {activeSubTab === 'nilai' && (
        <div className="space-y-3">
          {filteredGradebookRows.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center space-y-2">
              <p className="font-display text-base font-semibold text-slate-900">
                Tidak Ada Data Penilaian yang Cocok
              </p>
              <p className="text-xs sm:text-sm text-slate-500">
                Ubah filter kelas, mapel, status setoran, atau status review untuk melihat daftar lain.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="grid grid-cols-1 gap-3 lg:hidden">
                {filteredGradebookRows.map((row) => {
                  const revId = buildSupervisionReviewId('nilai', row.pairId);
                  const isBusy = quickSavingId === revId;
                  return (
                    <article
                      key={row.pairId}
                      className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-sky-800">
                            Kelas {row.className} ·{' '}
                            {row.isSubmitted ? 'Sudah Setor' : 'Draf'}
                          </p>
                          <h3 className="font-display text-sm font-bold text-slate-900">
                            {row.subjectName}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {row.teacherName}
                            {row.teacherNip ? ` · NIP ${row.teacherNip}` : ''}
                          </p>
                        </div>
                        <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums shrink-0">
                          KKTP {row.kktp}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs tabular-nums">
                        <div>
                          <p className="text-slate-500">Progres</p>
                          <p className="font-mono font-semibold text-slate-900">
                            {row.filledStudents}/{row.studentCount} siswa
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Rata Kelas</p>
                          <p className="font-mono font-semibold text-slate-900">
                            {row.classAvg !== null ? row.classAvg.toFixed(1) : '—'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Tuntas</p>
                          <p className="font-mono font-semibold text-emerald-700">
                            {row.tuntasCount}/{row.studentCount}
                          </p>
                        </div>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-3 space-y-1 border border-slate-200/70">
                        <div className="flex items-center justify-between gap-2">
                          {getReviewStatusText(row.review)}
                          {row.review?.updatedAt && (
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {formatTimestampIndo(row.review.updatedAt)}
                            </span>
                          )}
                        </div>
                        {row.review?.catatan && (
                          <p className="text-xs text-slate-700">
                            <span className="font-semibold">Catatan:</span>{' '}
                            {row.review.catatan}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => setInspectGradeRow(row)}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span>Nilai</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleQuickApprove({
                              targetType: 'nilai',
                              targetId: row.pairId,
                              classId: row.classId,
                              subjectId: row.subjectId,
                              guruNama: row.teacherName,
                            })
                          }
                          className="min-h-[44px] inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{isBusy ? '...' : 'Setujui'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openReviewModal({
                              targetType: 'nilai',
                              targetId: row.pairId,
                              classId: row.classId,
                              subjectId: row.subjectId,
                              guruNama: row.teacherName,
                              label: `Penilaian ${row.subjectName} — Kelas ${row.className}`,
                              initialStatus: 'revisi',
                              initialCatatan: row.review?.catatan ?? '',
                            })
                          }
                          className="min-h-[44px] inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl"
                        >
                          <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
                          <span>Revisi</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4 min-w-[180px]">Kelas &amp; Mapel</th>
                        <th className="py-3 px-4 min-w-[170px]">Guru Pengampu</th>
                        <th className="py-3 px-4 text-center">Kolom Asesmen</th>
                        <th className="py-3 px-4 text-center">Progres Nilai</th>
                        <th className="py-3 px-4 text-right">Rata / Tuntas</th>
                        <th className="py-3 px-4">Setoran</th>
                        <th className="py-3 px-4 min-w-[200px]">Status &amp; Catatan</th>
                        <th className="py-3 px-4 min-w-[235px] text-right">Tindakan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredGradebookRows.map((row) => {
                        const revId = buildSupervisionReviewId('nilai', row.pairId);
                        const isBusy = quickSavingId === revId;
                        const countF = row.assessments.filter(
                          (a) => a.jenis === 'formatif',
                        ).length;
                        const countLm = row.assessments.filter(
                          (a) => a.jenis === 'sumatif_lm',
                        ).length;
                        const countPts = row.assessments.filter(
                          (a) => a.jenis === 'sumatif_tengah',
                        ).length;
                        const countSas = row.assessments.filter(
                          (a) => a.jenis === 'sumatif_akhir',
                        ).length;

                        return (
                          <tr
                            key={row.pairId}
                            className="hover:bg-slate-50/70 align-middle"
                          >
                            <td className="py-3.5 px-4">
                              <p className="text-xs font-semibold text-slate-900">
                                {row.subjectName}
                              </p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                Kelas {row.className} · KKTP {row.kktp}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="text-xs text-slate-800">
                                {row.teacherName}
                              </p>
                              {row.teacherNip && (
                                <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                                  NIP {row.teacherNip}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-center text-xs font-mono text-slate-600 tabular-nums">
                              {row.assessments.length === 0
                                ? '0'
                                : `F:${countF} · LM:${countLm} · PTS:${countPts} · SAS:${countSas}`}
                            </td>
                            <td className="py-3.5 px-4 text-center text-xs font-mono font-semibold text-slate-800 tabular-nums">
                              {row.filledStudents}/{row.studentCount}
                            </td>
                            <td className="py-3.5 px-4 text-right text-xs font-mono tabular-nums">
                              <p className="font-semibold text-slate-900">
                                {row.classAvg !== null
                                  ? row.classAvg.toFixed(1)
                                  : '—'}
                              </p>
                              <p className="text-[11px] text-emerald-700">
                                Tuntas {row.tuntasCount}/{row.studentCount}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 text-xs">
                              {row.isSubmitted ? (
                                <span className="font-semibold text-sky-700">
                                  Sudah Setor
                                </span>
                              ) : (
                                <span className="text-slate-500">Draf</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 space-y-1">
                              {getReviewStatusText(row.review)}
                              {row.review?.catatan && (
                                <p className="text-xs text-slate-700 leading-snug line-clamp-2">
                                  {row.review.catatan}
                                </p>
                              )}
                              {row.review && (
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  {row.review.reviewerNama}
                                  {row.review.updatedAt
                                    ? ` · ${formatTimestampIndo(row.review.updatedAt)}`
                                    : ''}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectGradeRow(row)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Lihat</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickApprove({
                                      targetType: 'nilai',
                                      targetId: row.pairId,
                                      classId: row.classId,
                                      subjectId: row.subjectId,
                                      guruNama: row.teacherName,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{isBusy ? '...' : 'Setujui'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openReviewModal({
                                      targetType: 'nilai',
                                      targetId: row.pairId,
                                      classId: row.classId,
                                      subjectId: row.subjectId,
                                      guruNama: row.teacherName,
                                      label: `Penilaian ${row.subjectName} — Kelas ${row.className}`,
                                      initialStatus: 'revisi',
                                      initialCatatan: row.review?.catatan ?? '',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg whitespace-nowrap"
                                >
                                  <MessageSquareText className="w-3.5 h-3.5" />
                                  <span>Revisi</span>
                                </button>
                                {row.review && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        id: row.review!.id,
                                        label: `status review nilai ${row.subjectName} Kelas ${row.className}`,
                                      })
                                    }
                                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                    title="Hapus status review"
                                    aria-label="Hapus status review"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal: Give Approval / Revision Note */}
      <Modal
        open={Boolean(reviewModal)}
        onClose={() => !savingReview && setReviewModal(null)}
        title="Beri Keputusan Supervisi"
        subtitle={reviewModal?.label}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmitReviewModal} className="space-y-4">
          {modalError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
              {modalError}
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2">
              Keputusan Pemeriksaan
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setModalStatus('disetujui')}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-semibold rounded-xl border transition-colors ${
                  modalStatus === 'disetujui'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Disetujui</span>
              </button>
              <button
                type="button"
                onClick={() => setModalStatus('revisi')}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-semibold rounded-xl border transition-colors ${
                  modalStatus === 'revisi'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Minta Revisi</span>
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="supervisi-catatan"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Catatan untuk Guru{' '}
              {modalStatus === 'revisi' ? (
                <span className="text-rose-600">* (wajib untuk revisi)</span>
              ) : (
                <span className="text-slate-400 font-normal">(opsional)</span>
              )}
            </label>
            <textarea
              id="supervisi-catatan"
              rows={4}
              value={modalCatatan}
              onChange={(e) => setModalCatatan(e.target.value)}
              maxLength={1000}
              placeholder={
                modalStatus === 'revisi'
                  ? 'Tuliskan bagian yang perlu dilengkapi atau diperbaiki oleh guru...'
                  : 'Tambahkan apresiasi atau arahan singkat (opsional)...'
              }
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600 resize-y"
            />
            <p className="text-[11px] text-slate-400 text-right mt-1 tabular-nums">
              {modalCatatan.length}/1000
            </p>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={savingReview}
              onClick={() => setReviewModal(null)}
              className="min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingReview}
              className={`min-h-[44px] sm:min-h-0 px-5 py-2 text-sm font-semibold text-white rounded-xl disabled:opacity-60 transition-colors ${
                modalStatus === 'revisi'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {savingReview
                ? 'Menyimpan...'
                : modalStatus === 'revisi'
                  ? 'Kirim Permintaan Revisi'
                  : 'Simpan Persetujuan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Read-only Grade Inspection */}
      <Modal
        open={Boolean(inspectGradeRow)}
        onClose={() => setInspectGradeRow(null)}
        title={
          inspectGradeRow
            ? `Daftar Nilai — ${inspectGradeRow.subjectName} (Kelas ${inspectGradeRow.className})`
            : 'Daftar Nilai'
        }
        subtitle={
          inspectGradeRow
            ? `Guru: ${inspectGradeRow.teacherName} · KKTP: ${inspectGradeRow.kktp} · Mode baca-saja untuk supervisi`
            : undefined
        }
        maxWidth="max-w-5xl"
      >
        {inspectGradeRow && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span>
                  Siswa:{' '}
                  <strong className="text-slate-900">
                    {inspectGradeRow.studentCount}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Terisi:{' '}
                  <strong className="text-slate-900">
                    {inspectGradeRow.filledStudents}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Rata Kelas:{' '}
                  <strong className="text-slate-900">
                    {inspectGradeRow.classAvg !== null
                      ? inspectGradeRow.classAvg.toFixed(1)
                      : '—'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Status Setor:{' '}
                  <strong
                    className={
                      inspectGradeRow.isSubmitted
                        ? 'text-sky-700'
                        : 'text-slate-700'
                    }
                  >
                    {inspectGradeRow.isSubmitted ? 'Sudah Disetor' : 'Draf'}
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const row = inspectGradeRow;
                    void handleQuickApprove({
                      targetType: 'nilai',
                      targetId: row.pairId,
                      classId: row.classId,
                      subjectId: row.subjectId,
                      guruNama: row.teacherName,
                    });
                    setInspectGradeRow(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Setujui Nilai</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const row = inspectGradeRow;
                    setInspectGradeRow(null);
                    openReviewModal({
                      targetType: 'nilai',
                      targetId: row.pairId,
                      classId: row.classId,
                      subjectId: row.subjectId,
                      guruNama: row.teacherName,
                      label: `Penilaian ${row.subjectName} — Kelas ${row.className}`,
                      initialStatus: 'revisi',
                      initialCatatan: row.review?.catatan ?? '',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  <span>Minta Revisi</span>
                </button>
              </div>
            </div>

            {inspectDetail.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8 border border-slate-200 rounded-xl">
                Belum ada data siswa di kelas ini.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                      <th className="py-2.5 px-2.5 text-center w-10">No</th>
                      <th className="py-2.5 px-2.5 min-w-[90px]">NIS</th>
                      <th className="py-2.5 px-3 min-w-[180px]">Nama Siswa</th>
                      {inspectGradeRow.assessments.map((col) => (
                        <th
                          key={col.id}
                          className="py-2.5 px-2 text-center min-w-[68px]"
                        >
                          {col.nama}
                        </th>
                      ))}
                      <th className="py-2.5 px-2.5 text-right">Murni</th>
                      <th className="py-2.5 px-2.5 text-right">Akhir</th>
                      <th className="py-2.5 px-2.5 text-center">KKTP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inspectDetail.map(({ no, student, record, summary }) => (
                      <tr key={student.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-2.5 text-center font-mono text-slate-500 tabular-nums">
                          {no}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-600 tabular-nums">
                          {student.nis || '-'}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {student.nama}
                        </td>
                        {inspectGradeRow.assessments.map((col) => {
                          const val = record?.scores?.[col.id];
                          return (
                            <td
                              key={col.id}
                              className={`py-2 px-2 text-center font-mono tabular-nums ${
                                typeof val === 'number' &&
                                val < inspectGradeRow.kktp
                                  ? 'text-rose-700 font-semibold'
                                  : 'text-slate-700'
                              }`}
                            >
                              {typeof val === 'number' ? val : '—'}
                            </td>
                          );
                        })}
                        <td className="py-2 px-2.5 text-right font-mono text-slate-700 tabular-nums">
                          {summary.nilaiMurni !== null
                            ? summary.nilaiMurni.toFixed(1)
                            : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {summary.nilaiAkhir !== null
                            ? summary.nilaiAkhir.toFixed(1)
                            : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {summary.tuntasKKTP === null ? (
                            <span className="text-slate-400">Belum</span>
                          ) : summary.tuntasKKTP ? (
                            <span className="font-semibold text-emerald-700">
                              Tuntas
                            </span>
                          ) : (
                            <span className="font-semibold text-rose-700">
                              Bimbingan
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal: Photo Preview */}
      <Modal
        open={Boolean(previewPhotoEntry)}
        onClose={() => setPreviewPhotoEntry(null)}
        title="Dokumentasi Foto Mengajar"
        subtitle={
          previewPhotoEntry
            ? `${previewPhotoEntry.materi} · ${formatIndoDate(previewPhotoEntry.tanggal)} · ${previewPhotoEntry.guruNama}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        {previewPhotoEntry?.fotoDataUrl && (
          <img
            src={previewPhotoEntry.fotoDataUrl}
            alt={`Foto kegiatan ${previewPhotoEntry.materi}`}
            className="w-full max-h-[70vh] object-contain rounded-xl border border-slate-200 bg-slate-50"
          />
        )}
      </Modal>

      {/* Confirm Delete Review */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Status Supervisi?"
        message={
          deleteTarget
            ? `Status review dan catatan untuk ${deleteTarget.label} akan dihapus sehingga kembali menjadi Menunggu Review.`
            : ''
        }
        confirmLabel={deleting ? 'Menghapus...' : 'Hapus Status'}
        danger
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
