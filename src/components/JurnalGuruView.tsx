import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileDown,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  NotebookPen,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Wand2,
  X,
} from 'lucide-react';
import type {
  BankTpItem,
  DatabaseState,
  JournalAbsentStatus,
  JournalAbsentStudent,
  SupervisionReview,
  TeacherJournalEntry,
  UserAccount,
} from '../types/curriculum.ts';
import {
  generateTpListAi,
  generateVariationKegiatanAi,
} from '../utils/aiClient.ts';
import {
  buildSupervisionReviewId,
  fetchDailyAttendanceByClassDate,
} from '../services/firestoreSync.ts';
import { formatNipLabel } from '../utils/calculations.ts';
import {
  exportJournalPDF,
  formatMonthIndo,
} from '../utils/journalPrintPdf.ts';
import { getStudentsForClass } from '../utils/studentOrder.ts';
import {
  getMateriOptionsFor,
  getTpOptionsFor,
  matchMapelOptionFromSubjectName,
} from '../utils/modulCurriculumData.ts';
import {
  canUserAccessClassSubject,
  getAllowedClassesForUserSubject,
  getAllowedSubjectsForUser,
  resolveValidClassSubjectPair,
} from '../utils/teachingAssignments.ts';
import {
  formatKegiatanDraft,
  getMergedTpBankOptions,
  loadBankTpFromStorage,
  normalizeTingkatDigit,
  saveBankTpToStorage,
  saveGeneratedTpItemsToBank,
} from '../utils/tpBankStorage.ts';
import { KopSuratHeader } from './KopSuratHeader.tsx';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

export interface JournalFormPayload {
  id?: string;
  classId: string;
  subjectId: string;
  tanggal: string;
  jamKe: string;
  tp: string;
  materi: string;
  kegiatanPembelajaran: string;
  absentStudents: JournalAbsentStudent[];
  catatanKendala?: string;
  refleksiTindakLanjut?: string;
  fotoDataUrl: string;
}

interface JurnalGuruViewProps {
  db: DatabaseState;
  currentUser: UserAccount;
  selectedClassId: string;
  selectedSubjectId: string;
  onChangeClass: (classId: string) => void;
  onChangeSubject: (subjectId: string) => void;
  onSaveJournal: (payload: JournalFormPayload) => Promise<void>;
  onDeleteJournal: (journalId: string) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

const ABSENT_STATUS_META: Record<
  JournalAbsentStatus,
  { label: string; short: string; badgeClass: string; activeBtn: string }
> = {
  S: {
    label: 'Sakit',
    short: 'S',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    activeBtn: 'bg-sky-600 text-white border-sky-600',
  },
  I: {
    label: 'Izin',
    short: 'I',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    activeBtn: 'bg-amber-500 text-white border-amber-500',
  },
  A: {
    label: 'Alpha',
    short: 'A',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    activeBtn: 'bg-rose-600 text-white border-rose-600',
  },
};

const SUBJECT_TAG_STYLES = [
  'bg-cyan-50 text-cyan-800 border-cyan-200',
  'bg-teal-50 text-teal-800 border-teal-200',
  'bg-sky-50 text-sky-800 border-sky-200',
  'bg-indigo-50 text-indigo-800 border-indigo-200',
  'bg-emerald-50 text-emerald-800 border-emerald-200',
  'bg-amber-50 text-amber-800 border-amber-200',
];

function formatIndoDate(isoDate: string, includeWeekday = true): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString('id-ID', {
    ...(includeWeekday ? { weekday: 'long' } : {}),
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function estimateDataUrlKb(dataUrl: string): number {
  if (!dataUrl) return 0;
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File yang dipilih harus berupa gambar (JPG, PNG, WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      el.src = objectUrl;
    });

    const attempts: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 960, quality: 0.68 },
      { maxDim: 800, quality: 0.58 },
      { maxDim: 640, quality: 0.48 },
    ];

    for (const { maxDim, quality } of attempts) {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tidak mendukung kompresi foto.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 195000) {
        return dataUrl;
      }
    }
    throw new Error('Ukuran foto terlalu besar. Silakan pilih foto dengan resolusi lebih kecil.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function JurnalGuruView({
  db,
  currentUser,
  selectedClassId,
  selectedSubjectId,
  onChangeClass,
  onChangeSubject,
  onSaveJournal,
  onDeleteJournal,
  onNotify,
}: JurnalGuruViewProps) {
  const isKurikulum = currentUser.role === 'kurikulum';
  const isKepalaSekolah = currentUser.role === 'kepala_sekolah';
  const canReadAll = isKurikulum || isKepalaSekolah;
  const todayStr = new Date().toISOString().slice(0, 10);
  const draftStorageKey = `sikurma_journal_draft_${currentUser.id}`;

  const allowedSubjects = useMemo(
    () => getAllowedSubjectsForUser(currentUser, db.subjects),
    [db.subjects, currentUser],
  );

  const allowedClasses = useMemo(
    () => getAllowedClassesForUserSubject(currentUser, db.classes),
    [db.classes, currentUser],
  );

  const [filterClassId, setFilterClassId] = useState<string>('ALL');
  const [filterSubjectId, setFilterSubjectId] = useState<string>('ALL');
  const [filterMonth, setFilterMonth] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const initialFormPair = resolveValidClassSubjectPair(
    currentUser,
    db.classes,
    db.subjects,
    selectedClassId,
    selectedSubjectId,
  );
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formClassId, setFormClassId] = useState<string>(initialFormPair.classId);
  const [formSubjectId, setFormSubjectId] = useState<string>(initialFormPair.subjectId);
  const [formTanggal, setFormTanggal] = useState<string>(todayStr);
  const [formJamKe, setFormJamKe] = useState<string>('1–2');
  const [formTp, setFormTp] = useState<string>('');
  const [formMateri, setFormMateri] = useState<string>('');
  const [formKegiatan, setFormKegiatan] = useState<string>('');
  const [formKendala, setFormKendala] = useState<string>('');
  const [formRefleksi, setFormRefleksi] = useState<string>('');
  const [formAbsent, setFormAbsent] = useState<JournalAbsentStudent[]>([]);
  const [formFotoDataUrl, setFormFotoDataUrl] = useState<string>('');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [bankTpLocal, setBankTpLocal] = useState<BankTpItem[]>(() =>
    loadBankTpFromStorage(),
  );
  const [selectedBankTpId, setSelectedBankTpId] = useState<string>('');
  const [variationIdx, setVariationIdx] = useState<number>(0);
  const [loadingTpAi, setLoadingTpAi] = useState(false);
  const [loadingVarAi, setLoadingVarAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [attendanceSyncNote, setAttendanceSyncNote] = useState<string>('');

  const [previewPhotoEntry, setPreviewPhotoEntry] = useState<TeacherJournalEntry | null>(null);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TeacherJournalEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const classMap = useMemo(
    () => new Map(db.classes.map((c) => [c.id, c])),
    [db.classes],
  );
  const subjectMap = useMemo(
    () => new Map(db.subjects.map((s) => [s.id, s])),
    [db.subjects],
  );
  const subjectIndexMap = useMemo(
    () => new Map(db.subjects.map((s, idx) => [s.id, idx])),
    [db.subjects],
  );

  const journals = useMemo(() => db.journals ?? [], [db.journals]);

  const reviewMap = useMemo(() => {
    const map = new Map<string, SupervisionReview>();
    for (const rv of db.supervisionReviews ?? []) {
      map.set(rv.id, rv);
    }
    return map;
  }, [db.supervisionReviews]);

  const accessibleJournals = useMemo(() => {
    if (canReadAll) return journals;
    return journals.filter(
      (j) =>
        j.guruUid === currentUser.id ||
        canUserAccessClassSubject(currentUser, j.classId, j.subjectId),
    );
  }, [journals, canReadAll, currentUser]);

  const filteredJournals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accessibleJournals.filter((j) => {
      if (filterClassId !== 'ALL' && j.classId !== filterClassId) return false;
      if (filterSubjectId !== 'ALL' && j.subjectId !== filterSubjectId) return false;
      if (filterMonth && !j.tanggal.startsWith(filterMonth)) return false;
      if (q) {
        const clsName = classMap.get(j.classId)?.nama.toLowerCase() ?? '';
        const subName = subjectMap.get(j.subjectId)?.nama.toLowerCase() ?? '';
        const hay = `${j.materi} ${j.tp} ${j.kegiatanPembelajaran} ${j.catatanKendala ?? ''} ${j.refleksiTindakLanjut ?? ''} ${j.guruNama} ${clsName} ${subName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    accessibleJournals,
    filterClassId,
    filterSubjectId,
    filterMonth,
    searchQuery,
    classMap,
    subjectMap,
  ]);

  const metrics = useMemo(() => {
    const currentMonthPrefix = todayStr.slice(0, 7);
    let totalAbsent = 0;
    let withPhoto = 0;
    let thisMonthCount = 0;
    for (const j of filteredJournals) {
      totalAbsent += j.absentStudents.length;
      if (j.fotoDataUrl) withPhoto += 1;
      if (j.tanggal.startsWith(currentMonthPrefix)) thisMonthCount += 1;
    }
    return {
      totalEntries: filteredJournals.length,
      totalAbsent,
      withPhoto,
      thisMonthCount,
    };
  }, [filteredJournals, todayStr]);

  // Save draft automatically in localStorage when creating a new journal
  useEffect(() => {
    if (!formOpen || editingId) return;
    try {
      const draft = {
        classId: formClassId,
        subjectId: formSubjectId,
        tanggal: formTanggal,
        jamKe: formJamKe,
        tp: formTp,
        materi: formMateri,
        kegiatanPembelajaran: formKegiatan,
        catatanKendala: formKendala,
        refleksiTindakLanjut: formRefleksi,
        absentStudents: formAbsent,
      };
      localStorage.setItem(draftStorageKey, JSON.stringify(draft));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    formOpen,
    editingId,
    draftStorageKey,
    formClassId,
    formSubjectId,
    formTanggal,
    formJamKe,
    formTp,
    formMateri,
    formKegiatan,
    formKendala,
    formRefleksi,
    formAbsent,
  ]);

  const classStudentsForForm = useMemo(
    () => getStudentsForClass(db.students, formClassId),
    [db.students, formClassId],
  );

  const visibleStudentsForForm = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return classStudentsForForm;
    return classStudentsForForm.filter(
      (s) =>
        s.nama.toLowerCase().includes(q) ||
        String(s.noAbsen ?? '').includes(q) ||
        s.nis.toLowerCase().includes(q),
    );
  }, [classStudentsForForm, studentSearch]);

  const formTingkatDigit = useMemo(
    () => normalizeTingkatDigit(classMap.get(formClassId)?.tingkat),
    [classMap, formClassId],
  );

  const subjectNameById = useMemo(
    () => Object.fromEntries(db.subjects.map((s) => [s.id, s.nama])),
    [db.subjects],
  );

  const bankTpOptions = useMemo(
    () =>
      getMergedTpBankOptions({
        localItems: bankTpLocal,
        teachingModules: db.teachingModules,
        subjectNameById,
        subjectId: formSubjectId,
        tingkat: formTingkatDigit,
      }),
    [
      bankTpLocal,
      db.teachingModules,
      subjectNameById,
      formSubjectId,
      formTingkatDigit,
    ],
  );

  const mapDailyRecordsToList = useCallback(
    (clsId: string, tgl: string, records: Record<string, string>) => {
      const roster = getStudentsForClass(db.students, clsId);
      const list: JournalAbsentStudent[] = [];
      roster.forEach((stu, idx) => {
        const st = records[stu.id];
        if (st === 'S' || st === 'I' || st === 'A') {
          list.push({
            studentId: stu.id,
            nama: stu.nama,
            noAbsen: stu.noAbsen ?? idx + 1,
            status: st,
          });
        }
      });
      return {
        list,
        note:
          list.length > 0
            ? `Otomatis menarik ${list.length} siswa tidak hadir (S/I/A) dari Menu Absensi tanggal ${tgl}.`
            : `Menu Absensi tanggal ${tgl} mencatat seluruh siswa hadir.`,
      };
    },
    [db.students],
  );

  const pullDailyAttendanceForClassDate = useCallback(
    (clsId: string, tgl: string): { list: JournalAbsentStudent[]; note: string; needsRemoteFetch: boolean } => {
      const pairKey = `${clsId}__${tgl}`;
      const dailyRec = db.dailyAttendance?.[pairKey];
      if (dailyRec) {
        const mapped = mapDailyRecordsToList(clsId, tgl, dailyRec.records ?? {});
        return { ...mapped, needsRemoteFetch: false };
      }
      return {
        list: [],
        note: `Belum ada data Absensi Harian untuk kelas & tanggal ${tgl} di Menu Absensi (Anda dapat menandai manual di bawah).`,
        needsRemoteFetch: Boolean(clsId && /^\d{4}-\d{2}-\d{2}$/.test(tgl)),
      };
    },
    [db.dailyAttendance, mapDailyRecordsToList],
  );

  const applyDailyAttendanceForClassDate = useCallback(
    (clsId: string, tgl: string) => {
      const pulled = pullDailyAttendanceForClassDate(clsId, tgl);
      setFormAbsent(pulled.list);
      setAttendanceSyncNote(pulled.note);
      if (pulled.needsRemoteFetch) {
        void fetchDailyAttendanceByClassDate(clsId, tgl).then((remote) => {
          if (!remote) return;
          const mapped = mapDailyRecordsToList(clsId, tgl, remote.records ?? {});
          setFormAbsent(mapped.list);
          setAttendanceSyncNote(mapped.note);
        });
      }
    },
    [mapDailyRecordsToList, pullDailyAttendanceForClassDate],
  );

  const tpSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ label: string; text: string }> = [];
    for (const a of db.assessments) {
      if (a.subjectId !== formSubjectId) continue;
      if (a.classId !== formClassId) continue;
      const clean = (a.deskripsiTp || '').trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        list.push({ label: a.nama, text: clean });
      }
    }
    return list.slice(0, 6);
  }, [db.assessments, formSubjectId, formClassId]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormError(null);
    setAiError(null);
    setPhotoError(null);
    setStudentSearch('');
    setFormFotoDataUrl('');
    setSelectedBankTpId('');
    setVariationIdx(0);
    setBankTpLocal(loadBankTpFromStorage());

    const preferredCls =
      filterClassId !== 'ALL' ? filterClassId : selectedClassId;
    const preferredSub =
      filterSubjectId !== 'ALL' ? filterSubjectId : selectedSubjectId;
    const defaultPair = resolveValidClassSubjectPair(
      currentUser,
      db.classes,
      db.subjects,
      preferredCls,
      preferredSub,
    );
    const defaultClass = defaultPair.classId;
    const defaultSubject = defaultPair.subjectId;

    let restored = false;
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (
          typeof parsed.tp === 'string' &&
          (parsed.tp.trim() ||
            String(parsed.materi ?? '').trim() ||
            String(parsed.kegiatanPembelajaran ?? '').trim())
        ) {
          const parsedPair = resolveValidClassSubjectPair(
            currentUser,
            db.classes,
            db.subjects,
            typeof parsed.classId === 'string' ? parsed.classId : defaultClass,
            typeof parsed.subjectId === 'string' ? parsed.subjectId : defaultSubject,
          );
          const validCls = parsedPair.classId || defaultClass;
          const validSub = parsedPair.subjectId || defaultSubject;
          const validTgl =
            typeof parsed.tanggal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.tanggal)
              ? parsed.tanggal
              : todayStr;
          setFormClassId(validCls);
          setFormSubjectId(validSub);
          setFormTanggal(validTgl);
          setFormJamKe(typeof parsed.jamKe === 'string' ? parsed.jamKe : '1–2');
          setFormTp(String(parsed.tp ?? ''));
          setFormMateri(String(parsed.materi ?? ''));
          setFormKegiatan(String(parsed.kegiatanPembelajaran ?? ''));
          setFormKendala(String(parsed.catatanKendala ?? ''));
          setFormRefleksi(String(parsed.refleksiTindakLanjut ?? ''));

          if (Array.isArray(parsed.absentStudents) && parsed.absentStudents.length > 0) {
            setFormAbsent(parsed.absentStudents as JournalAbsentStudent[]);
            setAttendanceSyncNote('Memuat daftar ketidakhadiran dari draf terakhir.');
          } else {
            applyDailyAttendanceForClassDate(validCls, validTgl);
          }
          restored = true;
        }
      }
    } catch {
      // Ignore malformed draft
    }

    if (!restored) {
      setFormClassId(defaultClass);
      setFormSubjectId(defaultSubject);
      setFormTanggal(todayStr);
      setFormJamKe('1–2');
      setFormTp('');
      setFormMateri('');
      setFormKegiatan('');
      setFormKendala('');
      setFormRefleksi('');
      applyDailyAttendanceForClassDate(defaultClass, todayStr);
    }
    setFormOpen(true);
  };

  const openEditModal = (entry: TeacherJournalEntry) => {
    setEditingId(entry.id);
    setFormClassId(entry.classId);
    setFormSubjectId(entry.subjectId);
    setFormTanggal(entry.tanggal);
    setFormJamKe(entry.jamKe || '1–2');
    setFormTp(entry.tp);
    setFormMateri(entry.materi);
    setFormKegiatan(entry.kegiatanPembelajaran);
    setFormKendala(entry.catatanKendala || '');
    setFormRefleksi(entry.refleksiTindakLanjut || '');
    setFormAbsent(entry.absentStudents ?? []);
    setFormFotoDataUrl(entry.fotoDataUrl || '');
    setStudentSearch('');
    setSelectedBankTpId('');
    setVariationIdx(0);
    setAiError(null);
    setAttendanceSyncNote('');
    setFormError(null);
    setPhotoError(null);
    setFormOpen(true);
  };

  const handleClassChangeInForm = (nextClassId: string) => {
    setFormClassId(nextClassId);
    onChangeClass(nextClassId);
    setSelectedBankTpId('');
    if (!isKurikulum && !canUserAccessClassSubject(currentUser, nextClassId, formSubjectId)) {
      const pair = resolveValidClassSubjectPair(
        currentUser,
        db.classes,
        db.subjects,
        nextClassId,
        undefined,
      );
      if (pair.subjectId) {
        setFormSubjectId(pair.subjectId);
        onChangeSubject(pair.subjectId);
      }
    }
    applyDailyAttendanceForClassDate(nextClassId, formTanggal);
  };

  const handleSubjectChangeInForm = (nextSubjectId: string) => {
    setFormSubjectId(nextSubjectId);
    setSelectedBankTpId('');
    onChangeSubject(nextSubjectId);
    if (!isKurikulum && !canUserAccessClassSubject(currentUser, formClassId, nextSubjectId)) {
      const pair = resolveValidClassSubjectPair(
        currentUser,
        db.classes,
        db.subjects,
        undefined,
        nextSubjectId,
      );
      if (pair.classId) {
        setFormClassId(pair.classId);
        onChangeClass(pair.classId);
        applyDailyAttendanceForClassDate(pair.classId, formTanggal);
      }
    }
  };

  const handleDateChangeInForm = (nextDate: string) => {
    setFormTanggal(nextDate);
    if (!editingId) {
      applyDailyAttendanceForClassDate(formClassId, nextDate);
    }
  };

  const resolveActiveFormSubject = () => {
    const direct = subjectMap.get(formSubjectId);
    if (direct) return direct;
    const fallback = allowedSubjects[0] ?? (!isKurikulum ? undefined : db.subjects[0]);
    if (fallback) {
      setFormSubjectId(fallback.id);
    }
    return fallback;
  };

  const handleLoadTpFromAi = async () => {
    const sub = resolveActiveFormSubject();
    if (!sub) {
      setAiError('Akun guru belum memiliki penugasan mata pelajaran aktif. Hubungi Urusan Kurikulum atau pilih mapel terlebih dahulu.');
      return;
    }
    setAiError(null);
    setLoadingTpAi(true);
    try {
      const generated = await generateTpListAi({
        tingkatKelas: formTingkatDigit,
        subjectName: sub.nama,
        semester: db.config.semester,
        tahunAjaran: db.config.tahunAjaran,
      });
      const updatedBank = saveGeneratedTpItemsToBank({
        tingkat: formTingkatDigit,
        subjectId: sub.id,
        subjectNama: sub.nama,
        semester: db.config.semester,
        source: 'ai',
        items: generated,
      });
      setBankTpLocal(updatedBank);

      onNotify?.(
        'success',
        `${generated.length} opsi TP & Materi Fase D (Kelas ${formTingkatDigit}) berhasil dimuat dan disimpan ke Bank TP.`,
      );
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Gagal memuat daftar TP Fase D dari AI.',
      );
    } finally {
      setLoadingTpAi(false);
    }
  };

  const handleLoadTpFromBuiltinCurriculum = () => {
    const sub = resolveActiveFormSubject();
    if (!sub) {
      setAiError('Akun guru belum memiliki penugasan mata pelajaran aktif. Hubungi Urusan Kurikulum atau pilih mapel terlebih dahulu.');
      return;
    }
    setAiError(null);
    const matchedMapel = matchMapelOptionFromSubjectName(sub.nama);
    const kelasSemStr = `Fase D / Kelas ${formTingkatDigit} / Semester ${db.config.semester}`;
    const topics = getMateriOptionsFor(matchedMapel, kelasSemStr);
    const generatedItems: Array<{
      tp: string;
      materi: string;
      kegiatanVariasi: Array<{
        label: string;
        pendahuluan: string;
        inti: string;
        penutup: string;
      }>;
    }> = [];

    for (const topic of topics) {
      const tps = getTpOptionsFor(matchedMapel, kelasSemStr, topic, '');
      for (const tpStr of tps) {
        generatedItems.push({
          tp: tpStr.slice(0, 380),
          materi: topic.slice(0, 220),
          kegiatanVariasi: [
            {
              label: 'Diskusi & Eksplorasi',
              pendahuluan: `Guru membuka pembelajaran dengan salam, doa, cek kehadiran, apersepsi topik ${topic}, dan menyampaikan tujuan pembelajaran.`,
              inti: `Peserta didik mengeksplorasi konsep ${topic}, berdiskusi dalam kelompok kecil untuk menyelesaikan aktivitas terkait TP, dan mempresentasikan hasilnya.`,
              penutup: `Guru bersama peserta didik menyimpulkan materi ${topic}, melakukan refleksi singkat, dan menyampaikan agenda pertemuan berikutnya.`,
            },
          ],
        });
      }
    }

    if (generatedItems.length === 0) {
      setAiError(`Data TP bawaan untuk ${sub.nama} Kelas ${formTingkatDigit} Semester ${db.config.semester} belum tersedia.`);
      return;
    }

    const updatedBank = saveGeneratedTpItemsToBank({
      tingkat: formTingkatDigit,
      subjectId: sub.id,
      subjectNama: sub.nama,
      semester: db.config.semester,
      source: 'manual',
      items: generatedItems,
    });
    setBankTpLocal(updatedBank);
    onNotify?.(
      'success',
      `${generatedItems.length} opsi TP & Materi Kurikulum (${matchedMapel} Kelas ${formTingkatDigit} ${db.config.semester}) berhasil dimuat ke Bank TP.`,
    );
  };

  const handleSelectBankTp = (bankId: string) => {
    setSelectedBankTpId(bankId);
    if (!bankId) return;
    const picked = bankTpOptions.find((item) => item.id === bankId);
    if (!picked) return;
    setFormTp(picked.tp);
    setFormMateri(picked.materi);
    setVariationIdx(0);
    if (picked.kegiatanVariasi.length > 0) {
      setFormKegiatan(formatKegiatanDraft(picked.kegiatanVariasi[0]));
    } else {
      setFormKegiatan(
        '1. Pendahuluan:\nGuru membuka pelajaran, memeriksa kehadiran, melakukan apersepsi, dan menyampaikan tujuan pembelajaran.\n\n2. Kegiatan Inti:\nPeserta didik mengeksplorasi materi pokok, berdiskusi dalam kelompok kecil, serta mempresentasikan hasil pemahaman.\n\n3. Penutup:\nGuru bersama peserta didik menyimpulkan materi, melakukan refleksi, dan menyampaikan rencana pertemuan berikutnya.',
      );
    }
  };

  const handleSwapActivityVariation = async () => {
    const sub = subjectMap.get(formSubjectId);
    const picked = selectedBankTpId
      ? bankTpOptions.find((item) => item.id === selectedBankTpId)
      : undefined;

    if (picked && picked.kegiatanVariasi.length > 1 && variationIdx + 1 < picked.kegiatanVariasi.length) {
      const nextIdx = variationIdx + 1;
      setVariationIdx(nextIdx);
      setFormKegiatan(formatKegiatanDraft(picked.kegiatanVariasi[nextIdx]));
      onNotify?.('info', `Variasi kegiatan diganti: ${picked.kegiatanVariasi[nextIdx].label}`);
      return;
    }

    if (!formTp.trim() || !formMateri.trim()) {
      setAiError('Pilih atau isi Tujuan Pembelajaran (TP) dan Materi Pokok terlebih dahulu.');
      return;
    }

    setAiError(null);
    setLoadingVarAi(true);
    try {
      const freshVar = await generateVariationKegiatanAi({
        tingkatKelas: formTingkatDigit,
        subjectName: sub?.nama ?? 'Mata Pelajaran SMP',
        tp: formTp.trim(),
        materi: formMateri.trim(),
        currentActivity: formKegiatan,
      });
      setFormKegiatan(formatKegiatanDraft(freshVar));

      if (picked && picked.source !== 'modul_ajar') {
        const nextBank = bankTpLocal.map((item) =>
          item.id === picked.id
            ? { ...item, kegiatanVariasi: [...item.kegiatanVariasi, freshVar].slice(-6) }
            : item,
        );
        saveBankTpToStorage(nextBank);
        setBankTpLocal(nextBank);
      }
      onNotify?.('success', `Variasi baru dibuat: ${freshVar.label}`);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Gagal membuat variasi kegiatan baru.',
      );
    } finally {
      setLoadingVarAi(false);
    }
  };

  const handleToggleStudentAbsent = (
    studentId: string,
    nama: string,
    noAbsen: number | undefined,
    status: JournalAbsentStatus,
  ) => {
    setFormAbsent((prev) => {
      const existingIdx = prev.findIndex((item) => item.studentId === studentId);
      if (existingIdx >= 0) {
        if (prev[existingIdx].status === status) {
          return prev.filter((item) => item.studentId !== studentId);
        }
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, status, nama, noAbsen } : item,
        );
      }
      return [...prev, { studentId, nama, noAbsen, status }].sort(
        (a, b) => (a.noAbsen ?? 999) - (b.noAbsen ?? 999),
      );
    });
  };

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setCompressingPhoto(true);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setFormFotoDataUrl(compressed);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Gagal memproses foto kegiatan.',
      );
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formClassId || !formSubjectId) {
      setFormError('Pilih kelas dan mata pelajaran terlebih dahulu.');
      return;
    }
    if (!isKurikulum && !canUserAccessClassSubject(currentUser, formClassId, formSubjectId)) {
      setFormError('Anda tidak ditugaskan mengajar mata pelajaran ini pada kelas tersebut.');
      return;
    }
    if (!formTp.trim()) {
      setFormError('Tujuan Pembelajaran (TP) wajib diisi.');
      return;
    }
    if (!formMateri.trim()) {
      setFormError('Materi pembelajaran wajib diisi.');
      return;
    }
    if (!formKegiatan.trim()) {
      setFormError('Uraian kegiatan pembelajaran wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      await onSaveJournal({
        ...(editingId ? { id: editingId } : {}),
        classId: formClassId,
        subjectId: formSubjectId,
        tanggal: formTanggal,
        jamKe: formJamKe.trim(),
        tp: formTp.trim(),
        materi: formMateri.trim(),
        kegiatanPembelajaran: formKegiatan.trim(),
        absentStudents: formAbsent,
        catatanKendala: formKendala.trim(),
        refleksiTindakLanjut: formRefleksi.trim(),
        fotoDataUrl: formFotoDataUrl,
      });
      if (!editingId) {
        try {
          localStorage.removeItem(draftStorageKey);
        } catch {
          // ignore
        }
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan jurnal mengajar.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteJournal(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
    const headers = [
      'No',
      'Tanggal',
      'Jam Ke',
      'Kelas',
      'Mata Pelajaran',
      'Guru Pengampu',
      'NIP',
      'Tujuan Pembelajaran (TP)',
      'Materi',
      'Kegiatan Pembelajaran',
      'Siswa Tidak Masuk',
      'Catatan Kejadian/Kendala Siswa',
      'Refleksi/Tindak Lanjut',
      'Dokumentasi Foto',
    ];
    const rows = filteredJournals.map((j, idx) => {
      const clsName = classMap.get(j.classId)?.nama ?? '-';
      const subName = subjectMap.get(j.subjectId)?.nama ?? '-';
      const absText =
        j.absentStudents.length === 0
          ? 'Nihil (Semua Hadir)'
          : j.absentStudents
              .map(
                (a) =>
                  `${a.noAbsen ? `${a.noAbsen}. ` : ''}${a.nama} (${a.status})`,
              )
              .join('; ');
      return [
        String(idx + 1),
        j.tanggal,
        j.jamKe || '-',
        clsName,
        subName,
        j.guruNama,
        j.guruNip || '-',
        j.tp,
        j.materi,
        j.kegiatanPembelajaran,
        absText,
        j.catatanKendala || '-',
        j.refleksiTindakLanjut || '-',
        j.fotoDataUrl ? 'Ada Foto' : 'Tidak Ada',
      ]
        .map(escapeCsv)
        .join(',');
    });
    const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jurnal-mengajar-${filterMonth || todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canModifyEntry = (entry: TeacherJournalEntry) =>
    isKurikulum || (!isKepalaSekolah && entry.guruUid === currentUser.id);

  const activeSubjectObj =
    filterSubjectId !== 'ALL' ? subjectMap.get(filterSubjectId) : undefined;
  const printSignerName =
    activeSubjectObj?.guruPengampu ||
    currentUser.nama ||
    db.config.wakaKurikulum;
  const printSignerNip =
    activeSubjectObj?.nipGuru ||
    currentUser.nip ||
    db.config.nipWakaKurikulum ||
    '';

  const handleExportPdf = () => {
    if (filteredJournals.length === 0) return;
    exportJournalPDF({
      config: db.config,
      journals: filteredJournals,
      classes: db.classes,
      subjects: db.subjects,
      filterClassId,
      filterSubjectId,
      filterMonth,
      signerName: printSignerName,
      signerNip: printSignerNip,
    });
  };

  const handlePrintRekap = () => {
    if (filteredJournals.length === 0) return;
    let didPrint = false;
    const onBeforePrint = () => {
      didPrint = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });
    try {
      window.print();
    } catch {
      didPrint = false;
    }
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!didPrint) {
        handleExportPdf();
        onNotify?.(
          'info',
          'Dialog cetak browser diblokir di mode ini. Rekap jurnal otomatis diunduh sebagai file PDF.',
        );
      }
    }, 350);
  };

  const journalPrintContent = (
    <div className="bg-white text-black">
      {/* Kop Surat Sekolah */}
      <KopSuratHeader
        config={db.config}
        compact
        extraLine={`Tahun Ajaran ${db.config.tahunAjaran} · Semester ${db.config.semester}`}
      />

      <div className="text-center mb-3">
        <h2 className="text-sm font-bold uppercase underline">
          {filterMonth
            ? `Laporan Jurnal Harian Mengajar Bulanan (${formatMonthIndo(filterMonth)})`
            : 'Laporan Jurnal Harian Mengajar Guru'}
        </h2>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs mb-3">
        <div>
          <p>
            <strong>Kelas:</strong>{' '}
            {filterClassId === 'ALL'
              ? 'Semua Kelas'
              : `Kelas ${classMap.get(filterClassId)?.nama ?? '-'}`}
          </p>
          <p>
            <strong>Mata Pelajaran:</strong>{' '}
            {filterSubjectId === 'ALL'
              ? 'Semua Mata Pelajaran'
              : subjectMap.get(filterSubjectId)?.nama ?? '-'}
          </p>
        </div>
        <div className="text-right">
          <p>
            <strong>Guru:</strong> {printSignerName}
          </p>
          {printSignerNip && (
            <p>
              <strong>{formatNipLabel(printSignerNip)}</strong>
            </p>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-black text-xs">
          <thead>
            <tr className="bg-gray-100">
              <th className="border border-black p-1.5 w-8 text-center">No</th>
              <th className="border border-black p-1.5 w-24">Tanggal / Jam</th>
              <th className="border border-black p-1.5 w-24">Kelas &amp; Mapel</th>
              <th className="border border-black p-1.5">TP &amp; Materi</th>
              <th className="border border-black p-1.5">Kegiatan Pembelajaran</th>
              <th className="border border-black p-1.5 w-32">Siswa Tidak Masuk</th>
              <th className="border border-black p-1.5 w-36">Kendala &amp; Refleksi</th>
              <th className="border border-black p-1.5 w-16 text-center">Foto</th>
            </tr>
          </thead>
          <tbody>
            {filteredJournals.map((entry, idx) => {
              const cls = classMap.get(entry.classId);
              const sub = subjectMap.get(entry.subjectId);
              return (
                <tr key={entry.id} className="align-top">
                  <td className="border border-black p-1.5 text-center tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-black p-1.5 tabular-nums">
                    <div className="font-semibold">{entry.tanggal}</div>
                    {entry.jamKe && <div>Jam ke-{entry.jamKe}</div>}
                  </td>
                  <td className="border border-black p-1.5">
                    <div className="font-semibold">Kls {cls?.nama ?? '-'}</div>
                    <div>{sub?.nama ?? '-'}</div>
                  </td>
                  <td className="border border-black p-1.5">
                    <div className="font-semibold">{entry.materi}</div>
                    <div className="mt-0.5">TP: {entry.tp}</div>
                  </td>
                  <td className="border border-black p-1.5 whitespace-pre-line">
                    {entry.kegiatanPembelajaran}
                  </td>
                  <td className="border border-black p-1.5">
                    {entry.absentStudents.length === 0 ? (
                      'Nihil (Hadir semua)'
                    ) : (
                      <ul className="space-y-0.5">
                        {entry.absentStudents.map((stu) => (
                          <li key={stu.studentId}>
                            {stu.noAbsen ? `${stu.noAbsen}. ` : ''}
                            {stu.nama} ({stu.status})
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="border border-black p-1.5 space-y-1">
                    {entry.catatanKendala && (
                      <div>
                        <strong>Kendala:</strong> {entry.catatanKendala}
                      </div>
                    )}
                    {entry.refleksiTindakLanjut && (
                      <div>
                        <strong>Refleksi:</strong> {entry.refleksiTindakLanjut}
                      </div>
                    )}
                    {!entry.catatanKendala && !entry.refleksiTindakLanjut && '-'}
                  </td>
                  <td className="border border-black p-1 text-center">
                    {entry.fotoDataUrl ? (
                      <img
                        src={entry.fotoDataUrl}
                        alt="Dokumentasi"
                        className="w-14 h-11 object-cover mx-auto"
                      />
                    ) : (
                      '-'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-2 gap-8 mt-8 text-xs">
        <div>
          <p>Mengetahui,</p>
          <p>Kepala Sekolah</p>
          <div className="h-14" />
          <p className="font-bold underline">{db.config.kepalaSekolah || '-'}</p>
          {db.config.nipKepalaSekolah && (
            <p>{formatNipLabel(db.config.nipKepalaSekolah)}</p>
          )}
        </div>
        <div className="text-right">
          <p>
            {db.config.kota || 'Sukowono'},{' '}
            {formatIndoDate(todayStr, false)}
          </p>
          <p>Guru Mata Pelajaran</p>
          <div className="h-14" />
          <p className="font-bold underline">{printSignerName}</p>
          {printSignerNip && <p>{formatNipLabel(printSignerNip)}</p>}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Screen UI */}
      <div className="space-y-5 sm:space-y-6 no-print">
        {/* Vibrant Hero Header */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-cyan-700 via-teal-700 to-emerald-700 text-white p-5 sm:p-6 shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/10 blur-2xl"
          />
          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-white/20 border border-white/25 flex items-center justify-center shrink-0">
                  <NotebookPen className="w-5 h-5 text-white" />
                </span>
                <h1 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-white">
                  Jurnal Harian Mengajar Guru
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-cyan-50/95 leading-relaxed">
                Catat pelaksanaan tatap muka setiap kelas: tanggal, TP, materi, kegiatan pembelajaran, siswa tidak masuk, serta foto dokumentasi kelas.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-cyan-100">
                <span className="font-medium text-white">
                  {currentUser.nama}
                </span>
                {currentUser.nip && (
                  <span className="font-mono tabular-nums">
                    NIP {currentUser.nip}
                  </span>
                )}
                <span>
                  {db.config.namaSekolah} · Sem. {db.config.semester}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              {!isKepalaSekolah ? (
                <button
                  type="button"
                  onClick={openCreateModal}
                  disabled={allowedSubjects.length === 0 || allowedClasses.length === 0}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-teal-800 bg-white hover:bg-cyan-50 disabled:opacity-60 rounded-xl shadow-xs transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Catat Jurnal Tatap Muka</span>
                </button>
              ) : (
                <span className="text-xs font-medium text-cyan-50">
                  Mode baca-saja · Beri persetujuan/revisi di menu Supervisi &amp; Acc
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Summary Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
            <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-cyan-500 to-teal-500" />
            <div className="p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">Total Pertemuan</p>
                <span className="w-8 h-8 rounded-lg bg-cyan-50 text-cyan-700 flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </span>
              </div>
              <p className="font-mono text-xl sm:text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
                {metrics.totalEntries}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Catatan tatap muka</p>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
            <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-emerald-500 to-teal-400" />
            <div className="p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">Bulan Ini</p>
                <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4" />
                </span>
              </div>
              <p className="font-mono text-xl sm:text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">
                {metrics.thisMonthCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Pertemuan tercatat</p>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
            <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-amber-500 to-rose-400" />
            <div className="p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">Tidak Masuk</p>
                <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                  <UserX className="w-4 h-4" />
                </span>
              </div>
              <p className="font-mono text-xl sm:text-2xl font-bold text-rose-700 mt-1.5 tabular-nums">
                {metrics.totalAbsent}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Akumulasi S / I / A</p>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
            <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-sky-500 to-indigo-500" />
            <div className="p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">Foto Kegiatan</p>
                <span className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                  <Camera className="w-4 h-4" />
                </span>
              </div>
              <p className="font-mono text-xl sm:text-2xl font-bold text-sky-700 mt-1.5 tabular-nums">
                {metrics.withPhoto}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Jurnal terdokumentasi</p>
            </div>
          </div>
        </div>

        {/* Filter & Export Toolbar */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Filter Kelas
              </label>
              <select
                value={filterClassId}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterClassId(val);
                  if (val !== 'ALL') onChangeClass(val);
                }}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="ALL">Semua Kelas ({(canReadAll ? db.classes : allowedClasses).length})</option>
                {(canReadAll ? db.classes : allowedClasses).map((c) => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.nama}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Filter Mata Pelajaran
              </label>
              <select
                value={filterSubjectId}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterSubjectId(val);
                  if (val !== 'ALL') onChangeSubject(val);
                }}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="ALL">
                  Semua Mapel ({allowedSubjects.length})
                </option>
                {allowedSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Filter Bulan
              </label>
              <input
                type="month"
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Cari TP / Materi / Kegiatan
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ketik kata kunci..."
                  className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <div className="hidden sm:inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    viewMode === 'cards'
                      ? 'bg-white text-cyan-800 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Kartu</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    viewMode === 'table'
                      ? 'bg-white text-cyan-800 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Tabel</span>
                </button>
              </div>

              {(filterClassId !== 'ALL' ||
                filterSubjectId !== 'ALL' ||
                filterMonth ||
                searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterClassId('ALL');
                    setFilterSubjectId('ALL');
                    setFilterMonth('');
                    setSearchQuery('');
                  }}
                  className="min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-lg transition-colors"
                >
                  Reset Filter
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredJournals.length === 0}
                className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Ekspor CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={filteredJournals.length === 0}
                className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintPreviewOpen(true)}
                disabled={filteredJournals.length === 0}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-700 hover:to-teal-700 disabled:opacity-50 rounded-xl shadow-2xs transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Laporan Jurnal Bulanan</span>
              </button>
            </div>
          </div>
        </div>

        {/* Empty State */}
        {allowedSubjects.length === 0 ? (
          <div className="bg-white border border-amber-200 rounded-2xl p-6 sm:p-8 text-center space-y-2">
            <p className="font-display text-base font-semibold text-slate-900">
              Belum Ada Mata Pelajaran Diampu
            </p>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Akun guru Anda belum dipasangkan ke mata pelajaran apa pun. Hubungi Urusan Kurikulum untuk menetapkan mapel pada Master Data → Akun Pengguna.
            </p>
          </div>
        ) : filteredJournals.length === 0 ? (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-8 sm:p-12 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-cyan-50 text-cyan-700 flex items-center justify-center mx-auto">
              <NotebookPen className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900">
                {accessibleJournals.length === 0
                  ? 'Belum Ada Jurnal Mengajar Tercatat'
                  : 'Tidak Ada Jurnal yang Cocok dengan Filter'}
              </h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                {accessibleJournals.length === 0
                  ? 'Mulai catat jurnal tatap muka harian untuk merekam TP, materi, kegiatan pembelajaran, ketidakhadiran siswa, dan foto kelas.'
                  : 'Ubah filter kelas, mata pelajaran, bulan, atau kata kunci pencarian untuk melihat catatan lainnya.'}
              </p>
            </div>
            {accessibleJournals.length === 0 && !isKepalaSekolah && (
              <button
                type="button"
                onClick={openCreateModal}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-700 hover:to-teal-700 rounded-xl shadow-xs transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Jurnal Pertama</span>
              </button>
            )}
          </div>
        ) : viewMode === 'table' ? (
          /* Desktop Table Mode */
          <div className="hidden sm:block bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto gradebook-scroll">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-12 text-center">No</th>
                    <th className="py-3 px-4 min-w-[140px]">Tanggal &amp; Jam</th>
                    <th className="py-3 px-4 min-w-[160px]">Kelas &amp; Mapel</th>
                    <th className="py-3 px-4 min-w-[220px]">TP &amp; Materi</th>
                    <th className="py-3 px-4 min-w-[240px]">Kegiatan Pembelajaran</th>
                    <th className="py-3 px-4 min-w-[180px]">Siswa Tidak Masuk</th>
                    <th className="py-3 px-4 w-24 text-center">Foto</th>
                    <th className="py-3 px-4 w-28 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredJournals.map((entry, idx) => {
                    const cls = classMap.get(entry.classId);
                    const sub = subjectMap.get(entry.subjectId);
                    const tagClass =
                      SUBJECT_TAG_STYLES[
                        (subjectIndexMap.get(entry.subjectId) ?? 0) %
                          SUBJECT_TAG_STYLES.length
                      ];
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/70 align-top">
                        <td className="py-3.5 px-4 text-center font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-900 text-xs sm:text-sm tabular-nums">
                            {formatIndoDate(entry.tanggal, false)}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {entry.jamKe ? `Jam ke-${entry.jamKe}` : 'Tatap muka'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                            Kelas {cls?.nama ?? '-'}
                          </span>
                          <div>
                            <span
                              className={`inline-block px-2 py-0.5 text-xs font-medium rounded-md border ${tagClass}`}
                            >
                              {sub?.nama ?? '-'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {entry.guruNama}
                            {entry.guruNip ? ` · NIP ${entry.guruNip}` : ''}
                          </p>
                          {(() => {
                            const rv = reviewMap.get(
                              buildSupervisionReviewId('jurnal', entry.id),
                            );
                            if (!rv) return null;
                            return (
                              <p
                                className={`text-[11px] pt-0.5 flex items-start gap-1 ${
                                  rv.status === 'disetujui'
                                    ? 'text-emerald-700 font-medium'
                                    : 'text-amber-800 font-medium'
                                }`}
                              >
                                {rv.status === 'disetujui' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                ) : (
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                )}
                                <span>
                                  {rv.status === 'disetujui'
                                    ? 'Disetujui'
                                    : 'Perlu Revisi'}
                                  {rv.catatan ? ` · ${rv.catatan}` : ''}
                                </span>
                              </p>
                            );
                          })()}
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <p className="font-semibold text-slate-900 text-xs sm:text-sm">
                            {entry.materi}
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            <span className="font-medium text-cyan-800">TP:</span> {entry.tp}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 space-y-1.5">
                          <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed line-clamp-4">
                            {entry.kegiatanPembelajaran}
                          </p>
                          {entry.catatanKendala && (
                            <p className="text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200/70 rounded-md px-2 py-1 line-clamp-2">
                              <span className="font-semibold">Kendala:</span> {entry.catatanKendala}
                            </p>
                          )}
                          {entry.refleksiTindakLanjut && (
                            <p className="text-[11px] text-emerald-800 bg-emerald-50/80 border border-emerald-200/70 rounded-md px-2 py-1 line-clamp-2">
                              <span className="font-semibold">Refleksi:</span> {entry.refleksiTindakLanjut}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {entry.absentStudents.length === 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                              <UserCheck className="w-3.5 h-3.5" />
                              Semua Hadir
                            </span>
                          ) : (
                            <div className="space-y-1">
                              {entry.absentStudents.map((stu) => (
                                <div
                                  key={stu.studentId}
                                  className={`text-xs px-2 py-0.5 rounded-md border inline-flex items-center gap-1 mr-1 ${
                                    ABSENT_STATUS_META[stu.status].badgeClass
                                  }`}
                                >
                                  <span className="font-mono tabular-nums font-semibold">
                                    {stu.status}
                                  </span>
                                  <span>
                                    {stu.noAbsen ? `${stu.noAbsen}. ` : ''}
                                    {stu.nama}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {entry.fotoDataUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewPhotoEntry(entry)}
                              className="inline-block rounded-lg overflow-hidden border border-slate-200 hover:border-cyan-500 transition-colors"
                              title="Lihat foto kegiatan"
                            >
                              <img
                                src={entry.fotoDataUrl}
                                alt={`Dokumentasi ${entry.materi}`}
                                className="w-14 h-14 object-cover"
                              />
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {canModifyEntry(entry) && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(entry)}
                                className="p-2 text-slate-500 hover:text-cyan-700 hover:bg-cyan-50 rounded-lg transition-colors"
                                title="Edit jurnal"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(entry)}
                                className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                title="Hapus jurnal"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* Card Grid Mode (HP-friendly & visual cards) */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredJournals.map((entry) => {
              const cls = classMap.get(entry.classId);
              const sub = subjectMap.get(entry.subjectId);
              const tagClass =
                SUBJECT_TAG_STYLES[
                  (subjectIndexMap.get(entry.subjectId) ?? 0) %
                    SUBJECT_TAG_STYLES.length
                ];
              return (
                <article
                  key={entry.id}
                  className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs flex flex-col"
                >
                  <div
                    aria-hidden="true"
                    className="h-1 w-full bg-gradient-to-r from-cyan-500 via-teal-500 to-emerald-400"
                  />
                  <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3.5">
                    {/* Card Top Metadata */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
                            Kelas {cls?.nama ?? '-'}
                          </span>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold rounded-lg border ${tagClass}`}
                          >
                            {sub?.nama ?? '-'}
                          </span>
                          {entry.jamKe && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-lg bg-cyan-50/70 text-cyan-800 border border-cyan-200/80 tabular-nums">
                              <Clock className="w-3 h-3" />
                              Jam {entry.jamKe}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-medium text-slate-600 flex items-center gap-1.5 tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                          <span>{formatIndoDate(entry.tanggal)}</span>
                        </p>
                      </div>

                      {canModifyEntry(entry) && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-2 flex items-center justify-center text-slate-500 hover:text-cyan-700 hover:bg-cyan-50 rounded-xl transition-colors"
                            aria-label="Edit jurnal"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(entry)}
                            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-2 flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors"
                            aria-label="Hapus jurnal"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Materi & TP */}
                    <div className="space-y-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Materi Pembelajaran
                        </p>
                        <h3 className="font-display text-base font-bold text-slate-900 mt-0.5 leading-snug">
                          {entry.materi}
                        </h3>
                      </div>

                      <div className="bg-cyan-50/60 border border-cyan-100 rounded-xl p-3">
                        <p className="text-[11px] font-semibold text-cyan-800 uppercase tracking-wide">
                          Tujuan Pembelajaran (TP)
                        </p>
                        <p className="text-xs sm:text-sm text-slate-800 mt-0.5 leading-relaxed">
                          {entry.tp}
                        </p>
                      </div>

                      <div className="bg-slate-50/90 border border-slate-200/70 rounded-xl p-3">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          Kegiatan Pembelajaran
                        </p>
                        <p className="text-xs sm:text-sm text-slate-700 mt-1 whitespace-pre-line leading-relaxed">
                          {entry.kegiatanPembelajaran}
                        </p>
                      </div>

                      {(entry.catatanKendala || entry.refleksiTindakLanjut) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {entry.catatanKendala && (
                            <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5">
                              <p className="text-[11px] font-semibold text-amber-800 uppercase tracking-wide">
                                Kejadian / Kendala Siswa
                              </p>
                              <p className="text-xs text-slate-700 mt-0.5 whitespace-pre-line">
                                {entry.catatanKendala}
                              </p>
                            </div>
                          )}
                          {entry.refleksiTindakLanjut && (
                            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-2.5">
                              <p className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide">
                                Refleksi &amp; Tindak Lanjut
                              </p>
                              <p className="text-xs text-slate-700 mt-0.5 whitespace-pre-line">
                                {entry.refleksiTindakLanjut}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Absent Students + Photo */}
                    <div className="pt-1 flex flex-col sm:flex-row sm:items-start justify-between gap-3 mt-auto">
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          Kehadiran Siswa
                        </p>
                        {entry.absentStudents.length === 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Nihil — Semua siswa hadir
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {entry.absentStudents.map((stu) => (
                              <span
                                key={stu.studentId}
                                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-lg border ${
                                  ABSENT_STATUS_META[stu.status].badgeClass
                                }`}
                              >
                                <span className="font-mono font-bold">
                                  {stu.status}
                                </span>
                                <span className="truncate max-w-[180px]">
                                  {stu.noAbsen ? `${stu.noAbsen}. ` : ''}
                                  {stu.nama}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {entry.fotoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoEntry(entry)}
                          className="group relative w-full sm:w-28 h-36 sm:h-24 rounded-xl overflow-hidden border border-slate-200 hover:border-cyan-500 transition-all shrink-0 text-left"
                        >
                          <img
                            src={entry.fotoDataUrl}
                            alt={`Foto kegiatan ${entry.materi}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[11px] font-medium">
                            <ImageIcon className="w-3 h-3" />
                            Lihat
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Status Supervisi Kepala Sekolah */}
                    {(() => {
                      const rv = reviewMap.get(
                        buildSupervisionReviewId('jurnal', entry.id),
                      );
                      if (!rv) return null;
                      return (
                        <div
                          className={`rounded-xl px-3 py-2 text-xs border flex items-start gap-2 ${
                            rv.status === 'disetujui'
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                              : 'bg-amber-50/80 border-amber-200 text-amber-900'
                          }`}
                        >
                          {rv.status === 'disetujui' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-semibold">
                              {rv.status === 'disetujui'
                                ? 'Disetujui'
                                : 'Perlu Revisi'}{' '}
                              <span className="font-normal opacity-80">
                                · {rv.reviewerNama}
                              </span>
                            </p>
                            {rv.catatan && (
                              <p className="leading-relaxed">{rv.catatan}</p>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Footer Guru & NIP */}
                    <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-medium text-slate-700">
                        Guru: {entry.guruNama}
                      </span>
                      {entry.guruNip && (
                        <span className="font-mono tabular-nums">
                          NIP {entry.guruNip}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Crisp Black & White Print Section */}
      <section className="hidden print:block bg-white text-black p-2">
        {journalPrintContent}
      </section>

      {/* Print Preview Modal */}
      <PrintPreviewModal
        open={printPreviewOpen}
        onClose={() => setPrintPreviewOpen(false)}
        title="Pratinjau Cetak — Jurnal Harian Mengajar"
        subtitle={`${filteredJournals.length} pertemuan · ${
          filterClassId === 'ALL'
            ? 'Semua Kelas'
            : `Kelas ${classMap.get(filterClassId)?.nama ?? '-'}`
        }`}
        paperOrientation="landscape"
        onPrintNow={handlePrintRekap}
        onDownloadPdf={handleExportPdf}
      >
        {journalPrintContent}
      </PrintPreviewModal>

      {/* Create / Edit Journal Modal */}
      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editingId ? 'Edit Jurnal Mengajar' : 'Catat Jurnal Harian Mengajar'}
        subtitle="Isi detail pertemuan tatap muka di kelas. Draf teks tersimpan otomatis di perangkat Anda."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
              {formError}
            </div>
          )}

          {/* Class & Subject */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kelas / Rombel *
              </label>
              <select
                value={formClassId}
                onChange={(e) => handleClassChangeInForm(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                {(isKurikulum ? db.classes : allowedClasses).map((c) => {
                  const taughtHere =
                    isKurikulum ||
                    canUserAccessClassSubject(currentUser, c.id, formSubjectId);
                  return (
                    <option key={c.id} value={c.id}>
                      Kelas {c.nama} ({c.tingkat})
                      {!isKurikulum && !taughtHere ? ' · Ganti Mapel' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mata Pelajaran *
              </label>
              <select
                value={formSubjectId}
                onChange={(e) => handleSubjectChangeInForm(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                {allowedSubjects.map((s) => {
                  const taughtInCls =
                    isKurikulum ||
                    canUserAccessClassSubject(currentUser, formClassId, s.id);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.nama}
                      {!isKurikulum && !taughtInCls ? ' · Ganti Kelas' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Date & Jam Ke 1-10 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Tatap Muka *
              </label>
              <input
                type="date"
                value={formTanggal}
                onChange={(e) => handleDateChangeInForm(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jam Ke- (1–10) *
              </label>
              <select
                value={formJamKe}
                onChange={(e) => setFormJamKe(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 tabular-nums"
              >
                <option value="1–2">Jam ke 1–2</option>
                <option value="3–4">Jam ke 3–4</option>
                <option value="5–6">Jam ke 5–6</option>
                <option value="7–8">Jam ke 7–8</option>
                <option value="9–10">Jam ke 9–10</option>
                {Array.from({ length: 10 }, (_, idx) => String(idx + 1)).map((num) => (
                  <option key={num} value={num}>
                    Jam ke-{num}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Cascading AI Bank TP Fase D */}
          <div className="border border-cyan-200 bg-gradient-to-br from-cyan-50/70 to-teal-50/60 rounded-2xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-cyan-950 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-700" />
                  <span>Bank TP &amp; Materi Fase D (Kelas {formTingkatDigit})</span>
                </p>
                <p className="text-[11px] text-cyan-800/90 mt-0.5">
                  Muat daftar TP AI sesuai CP Fase D terbaru atau pilih dari arsip Modul Ajar untuk mengisi TP, Materi, &amp; Kegiatan otomatis.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleLoadTpFromBuiltinCurriculum}
                  disabled={loadingTpAi}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-cyan-800 bg-white border border-cyan-300 hover:bg-cyan-50 disabled:opacity-60 rounded-xl shadow-2xs whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Muat TP Bawaan</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLoadTpFromAi()}
                  disabled={loadingTpAi}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-700 hover:to-teal-700 disabled:opacity-60 rounded-xl shadow-2xs whitespace-nowrap"
                >
                  {loadingTpAi ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Memuat TP Fase D...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Muat Daftar TP (AI)</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {aiError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {aiError}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-cyan-900 mb-1">
                Pilih TP &amp; Materi dari Bank TP Fase D ({bankTpOptions.length} tersimpan)
              </label>
              <select
                value={selectedBankTpId}
                onChange={(e) => handleSelectBankTp(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-white border border-cyan-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="">
                  {bankTpOptions.length === 0
                    ? '— Belum ada TP tersimpan; klik Muat TP Bawaan atau Muat Daftar TP (AI) di atas —'
                    : '— Pilih Tujuan Pembelajaran (TP) untuk isi otomatis —'}
                </option>
                {bankTpOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    [{item.source === 'modul_ajar' ? 'Modul Ajar' : item.source === 'manual' ? 'Kurikulum' : 'Bank AI'}] {item.materi} — {item.tp.slice(0, 75)}
                    {item.tp.length > 75 ? '…' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Tujuan Pembelajaran (TP) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Tujuan Pembelajaran (TP) *
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {formTp.length}/400
              </span>
            </div>
            <textarea
              value={formTp}
              onChange={(e) => setFormTp(e.target.value)}
              maxLength={400}
              rows={2}
              required
              placeholder="Contoh: Peserta didik mampu memahami konsep dan menyelesaikan soal..."
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
            {tpSuggestions.length > 0 && (
              <div className="mt-2 space-y-1">
                <p className="text-[11px] font-medium text-cyan-800 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Pilih cepat dari TP penilaian kelas:</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {tpSuggestions.map((sug, idx) => (
                    <button
                      key={`${sug.label}-${idx}`}
                      type="button"
                      onClick={() => setFormTp(sug.text)}
                      className="text-left px-2.5 py-1 text-[11px] font-medium text-cyan-800 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 rounded-lg transition-colors line-clamp-1 max-w-full"
                      title={sug.text}
                    >
                      {sug.label}: {sug.text.slice(0, 48)}
                      {sug.text.length > 48 ? '…' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Materi */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Materi Pokok *
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {formMateri.length}/240
              </span>
            </div>
            <input
              type="text"
              value={formMateri}
              onChange={(e) => setFormMateri(e.target.value)}
              maxLength={240}
              required
              placeholder="Contoh: Bilangan Bulat & Operasi Hitung Campuran"
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          {/* Kegiatan Pembelajaran */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup) *
              </label>
              <button
                type="button"
                onClick={() => void handleSwapActivityVariation()}
                disabled={loadingVarAi}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-800 hover:text-teal-950 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2.5 py-1 rounded-lg disabled:opacity-60 whitespace-nowrap"
              >
                {loadingVarAi ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Menyusun Variasi...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3 h-3" />
                    <span>Ganti Variasi Kegiatan</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              value={formKegiatan}
              onChange={(e) => setFormKegiatan(e.target.value)}
              maxLength={2000}
              rows={5}
              required
              placeholder="Tuliskan Pendahuluan, Kegiatan Inti, dan Penutup atau pilih TP di atas untuk isi otomatis..."
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          {/* Catatan Kendala & Refleksi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Catatan Kejadian / Kendala Siswa
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {formKendala.length}/1000
                </span>
              </div>
              <textarea
                value={formKendala}
                onChange={(e) => setFormKendala(e.target.value)}
                maxLength={1000}
                rows={2}
                placeholder="Misal: 3 siswa masih kesulitan memahami konsep pecahan..."
                className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Refleksi &amp; Tindak Lanjut
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {formRefleksi.length}/1000
                </span>
              </div>
              <textarea
                value={formRefleksi}
                onChange={(e) => setFormRefleksi(e.target.value)}
                maxLength={1000}
                rows={2}
                placeholder="Misal: Pertemuan berikutnya diawali latihan terbimbing 10 menit..."
                className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          {/* Siswa Tidak Masuk */}
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Siswa Tidak Masuk (Otomatis dari Menu Absensi &amp; Sesuai Urutan Absen)
                </p>
                {attendanceSyncNote ? (
                  <p className="text-[11px] text-cyan-800 font-medium mt-0.5">
                    {attendanceSyncNote}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Ketuk S (Sakit), I (Izin), atau A (Alpha) pada siswa yang tidak hadir.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyDailyAttendanceForClassDate(formClassId, formTanggal)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 bg-cyan-50 border border-cyan-200 rounded-lg hover:bg-cyan-100 whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Tarik dari Absensi</span>
                </button>
                {formAbsent.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFormAbsent([])}
                    className="text-xs font-medium text-rose-700 hover:underline whitespace-nowrap"
                  >
                    Reset Hadir Semua
                  </button>
                )}
              </div>
            </div>

            {formAbsent.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {formAbsent.map((stu) => (
                  <span
                    key={stu.studentId}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border ${
                      ABSENT_STATUS_META[stu.status].badgeClass
                    }`}
                  >
                    <span className="font-mono font-bold">{stu.status}</span>
                    <span>
                      {stu.noAbsen ? `${stu.noAbsen}. ` : ''}
                      {stu.nama}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormAbsent((prev) =>
                          prev.filter((item) => item.studentId !== stu.studentId),
                        )
                      }
                      className="hover:opacity-70 p-0.5"
                      aria-label={`Hapus ${stu.nama}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Cari nama atau no. absen siswa..."
                className="w-full min-h-[40px] pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div className="max-h-48 overflow-y-auto divide-y divide-slate-200/70 bg-white border border-slate-200 rounded-xl">
              {visibleStudentsForForm.length === 0 ? (
                <p className="p-3 text-xs text-slate-500 text-center">
                  Tidak ada siswa di kelas ini.
                </p>
              ) : (
                visibleStudentsForForm.map((stu, idx) => {
                  const selected = formAbsent.find(
                    (item) => item.studentId === stu.id,
                  );
                  const displayAbsen = stu.noAbsen ?? idx + 1;
                  return (
                    <div
                      key={stu.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-700 font-mono font-semibold flex items-center justify-center shrink-0 tabular-nums">
                          {displayAbsen}
                        </span>
                        <span className="font-medium text-slate-800 truncate">
                          {stu.nama}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {(['S', 'I', 'A'] as JournalAbsentStatus[]).map((st) => {
                          const active = selected?.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                handleToggleStudentAbsent(
                                  stu.id,
                                  stu.nama,
                                  stu.noAbsen ?? idx + 1,
                                  st,
                                )
                              }
                              className={`min-w-[36px] min-h-[36px] sm:min-w-[30px] sm:min-h-[30px] rounded-lg border text-xs font-bold transition-colors ${
                                active
                                  ? ABSENT_STATUS_META[st].activeBtn
                                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                              }`}
                              title={ABSENT_STATUS_META[st].label}
                            >
                              {st}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Foto Kegiatan Pembelajaran */}
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Foto Kegiatan Pembelajaran (Opsional)
                </p>
                <p className="text-[11px] text-slate-500">
                  Foto otomatis dikompresi ringan agar cepat disimpan dari HP.
                </p>
              </div>
              {formFotoDataUrl && (
                <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
                  {estimateDataUrlKb(formFotoDataUrl)} KB
                </span>
              )}
            </div>

            {photoError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                {photoError}
              </p>
            )}

            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handleSelectPhoto}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleSelectPhoto}
              className="hidden"
            />

            {formFotoDataUrl ? (
              <div className="space-y-2.5">
                <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 max-h-60 flex items-center justify-center">
                  <img
                    src={formFotoDataUrl}
                    alt="Preview foto kegiatan"
                    className="max-h-60 w-auto object-contain"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    disabled={compressingPhoto}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Ganti Foto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormFotoDataUrl('')}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Foto</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={compressingPhoto}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-cyan-800 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 rounded-xl transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>
                    {compressingPhoto ? 'Mengompresi...' : 'Ambil Foto Kamera HP'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={compressingPhoto}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {compressingPhoto ? 'Mengompresi...' : 'Pilih dari Galeri / File'}
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              disabled={saving}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || compressingPhoto}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-700 hover:to-teal-700 disabled:opacity-60 rounded-xl shadow-xs"
            >
              {saving
                ? 'Menyimpan ke Cloud...'
                : editingId
                  ? 'Simpan Perubahan'
                  : 'Simpan Jurnal Mengajar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Lightbox Photo Preview */}
      <Modal
        open={Boolean(previewPhotoEntry)}
        onClose={() => setPreviewPhotoEntry(null)}
        title={previewPhotoEntry?.materi || 'Dokumentasi Kegiatan'}
        subtitle={
          previewPhotoEntry
            ? `Kelas ${classMap.get(previewPhotoEntry.classId)?.nama ?? '-'} · ${
                subjectMap.get(previewPhotoEntry.subjectId)?.nama ?? '-'
              } · ${formatIndoDate(previewPhotoEntry.tanggal, false)}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        {previewPhotoEntry?.fotoDataUrl && (
          <div className="space-y-3">
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-900/5 flex items-center justify-center">
              <img
                src={previewPhotoEntry.fotoDataUrl}
                alt={previewPhotoEntry.materi}
                className="max-h-[65dvh] w-auto object-contain"
              />
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <p>
                <strong>TP:</strong> {previewPhotoEntry.tp}
              </p>
              <p>
                <strong>Guru:</strong> {previewPhotoEntry.guruNama}
                {previewPhotoEntry.guruNip ? ` (NIP ${previewPhotoEntry.guruNip})` : ''}
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Catatan Jurnal?"
        message={
          deleteTarget
            ? `Jurnal materi "${deleteTarget.materi}" tanggal ${formatIndoDate(
                deleteTarget.tanggal,
                false,
              )} akan dihapus permanen dari cloud.`
            : ''
        }
        confirmLabel={deleting ? 'Menghapus...' : 'Ya, Hapus'}
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
