import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  GripVertical,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ActivityType,
  Classroom,
  DatabaseState,
  RoleMode,
  SchoolConfig,
  Student,
  Subject,
  UserAccount,
} from '../types/curriculum.ts';
import { validateAndNormalizeDatabase } from '../utils/backupValidation.ts';
import { exportToCSV } from '../utils/calculations.ts';
import {
  downloadStudentTemplateXLSX,
  exportStudentsXLSX,
} from '../utils/studentExcel.ts';
import {
  getStudentsForClass,
  normalizeNoAbsen,
  sortStudentsByAbsen,
} from '../utils/studentOrder.ts';
import { sortSubjectsByCurriculum } from '../utils/subjectOrder.ts';
import {
  buildMasterTeacherOptions,
  findMasterTeacherByName,
  normalizeNipValue,
  normalizeTeacherName,
} from '../utils/teacherDirectory.ts';
import {
  compressLogoImageFile,
  isValidLogoDataUrl,
} from '../utils/kopSuratHelper.ts';
import { KopSuratHeader } from './KopSuratHeader.tsx';
import { StudentImportModal } from './StudentImportModal.tsx';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';
import { ActivityMasterTab } from './ActivityMasterTab.tsx';
import { UserManagementTab } from './UserManagementTab.tsx';

interface MasterDataViewProps {
  db: DatabaseState;
  currentUser: UserAccount | null;
  onUpdateConfig: (
    cfg: SchoolConfig,
    options?: { silent?: boolean },
  ) => Promise<void>;
  onAddClass: (cls: Omit<Classroom, 'id'>) => Promise<void>;
  onUpdateClass: (id: string, cls: Partial<Classroom>) => Promise<void>;
  onDeleteClass: (id: string) => Promise<void>;
  onAddStudent: (stu: Omit<Student, 'id'>) => Promise<void>;
  onBulkAddStudents: (payload: {
    classId?: string;
    autoCreateClasses: boolean;
    skipDuplicates: boolean;
    rows: Array<{
      noAbsen?: number;
      nis?: string;
      nisn?: string;
      nama: string;
      jenisKelamin?: 'L' | 'P';
      className?: string;
    }>;
  }) => Promise<void>;
  onUpdateStudent: (id: string, stu: Partial<Student>) => Promise<void>;
  onDeleteStudent: (id: string) => Promise<void>;
  onReorderClassStudents: (
    classId: string,
    orderedStudentIds: string[],
  ) => Promise<void>;
  onSortClassStudentsAZ: (classId: string) => Promise<void>;
  onAddSubject: (sub: Omit<Subject, 'id' | 'submittedClassIds'>) => Promise<void>;
  onUpdateSubject: (id: string, sub: Partial<Subject>) => Promise<void>;
  onDeleteSubject: (id: string) => Promise<void>;
  onReorderSubjects: (orderedIds: string[], toastMsg?: string) => Promise<void>;
  onSyncMissingAssessments: () => Promise<void>;
  onRestoreDatabase: (state: DatabaseState) => Promise<void>;
  onCreateUser: (payload: {
    email: string;
    nama: string;
    nip?: string;
    role: RoleMode;
    subjectIds: string[];
    teachingAssignments?: string[];
    waliClassId: string;
    isKokurikulerCoordinator?: boolean;
    isEkstrakurikulerCoordinator?: boolean;
    active: boolean;
    syncToCatalog?: boolean;
  }) => Promise<void>;
  onUpdateUser: (
    id: string,
    payload: {
      nama?: string;
      nip?: string;
      role?: RoleMode;
      subjectIds?: string[];
      teachingAssignments?: string[];
      waliClassId?: string;
      isKokurikulerCoordinator?: boolean;
      isEkstrakurikulerCoordinator?: boolean;
      active?: boolean;
      syncToCatalog?: boolean;
    },
  ) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
  onSyncTeachers: () => Promise<void>;
  onSaveActivityProgram: (payload: {
    id?: string;
    type: ActivityType;
    nama: string;
    jadwal: string;
    deskripsi: string;
    materiList: string[];
    teacherNames: string[];
    teacherEmails: string[];
    studentIds: string[];
    tahunAjaran: string;
    semester: 'Ganjil' | 'Genap';
    active: boolean;
  }) => Promise<void>;
  onDeleteActivityProgram: (programId: string) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

type MasterSubTab =
  | 'siswa'
  | 'kelas'
  | 'mapel'
  | 'kegiatan'
  | 'users'
  | 'sekolah'
  | 'backup';

export function MasterDataView({
  db,
  currentUser,
  onUpdateConfig,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
  onAddStudent,
  onBulkAddStudents,
  onUpdateStudent,
  onDeleteStudent,
  onReorderClassStudents,
  onSortClassStudentsAZ,
  onAddSubject,
  onUpdateSubject,
  onDeleteSubject,
  onReorderSubjects,
  onSyncMissingAssessments,
  onRestoreDatabase,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onSyncTeachers,
  onSaveActivityProgram,
  onDeleteActivityProgram,
  onNotify,
}: MasterDataViewProps) {
  const [subTab, setSubTab] = useState<MasterSubTab>('siswa');
  const [filterClassId, setFilterClassId] = useState<string>(
    db.classes[0]?.id ?? '',
  );
  const [searchStudent, setSearchStudent] = useState('');

  // Student Modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [stuNoAbsen, setStuNoAbsen] = useState('');
  const [stuNis, setStuNis] = useState('');
  const [stuNisn, setStuNisn] = useState('');
  const [stuNama, setStuNama] = useState('');
  const [stuGender, setStuGender] = useState<'L' | 'P'>('L');
  const [stuClassId, setStuClassId] = useState(db.classes[0]?.id ?? '');
  const [reorderingStudents, setReorderingStudents] = useState(false);

  // Bulk Import & Export Menu
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [exportMenuOpen]);

  // Class Modal
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<Classroom | null>(null);
  const [clsNama, setClsNama] = useState('');
  const [clsTingkat, setClsTingkat] = useState('VII');
  const [clsFase, setClsFase] = useState(db.config.faseDefault);
  const [clsWali, setClsWali] = useState('');
  const [clsNipWali, setClsNipWali] = useState('');

  // Subject Modal
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [subKode, setSubKode] = useState('');
  const [subNama, setSubNama] = useState('');
  const [subGuru, setSubGuru] = useState('');
  const [subNip, setSubNip] = useState('');
  const [subKktp, setSubKktp] = useState(75);
  const [subBobotF, setSubBobotF] = useState(30);
  const [subBobotLm, setSubBobotLm] = useState(30);
  const [subBobotPts, setSubBobotPts] = useState(20);
  const [subBobotSas, setSubBobotSas] = useState(20);

  // School Config Form
  const [cfgForm, setCfgForm] = useState<SchoolConfig>(db.config);
  const [savingCfg, setSavingCfg] = useState(false);
  const [cfgDirty, setCfgDirty] = useState(false);
  const cfgFormRef = useRef<SchoolConfig>(db.config);
  const cfgDirtyRef = useRef(false);
  const cfgSavingRef = useRef(false);
  const cfgVersionRef = useRef(0);
  const cfgDebounceTimerRef = useRef<number | null>(null);
  const onUpdateConfigRef = useRef(onUpdateConfig);
  onUpdateConfigRef.current = onUpdateConfig;
  const logoDinasInputRef = useRef<HTMLInputElement | null>(null);
  const logoSekolahInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingLogoSlot, setUploadingLogoSlot] = useState<'dinas' | 'sekolah' | null>(null);

  // Backup & Restore State
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    fileSizeKb: number;
    state: DatabaseState;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [isDraggingBackup, setIsDraggingBackup] = useState(false);

  // Subject drag & reorder state
  const [draggedSubjectId, setDraggedSubjectId] = useState<string | null>(null);
  const [dragOverSubjectId, setDragOverSubjectId] = useState<string | null>(null);
  const [reorderingSubjects, setReorderingSubjects] = useState(false);

  useEffect(() => {
    if (!cfgDirtyRef.current && !cfgSavingRef.current) {
      cfgFormRef.current = db.config;
      setCfgForm(db.config);
    }
    setFilterClassId((prev) =>
      !prev || db.classes.some((c) => c.id === prev)
        ? prev
        : db.classes[0]?.id ?? '',
    );
  }, [db.config, db.classes]);

  const performSaveConfig = async (silent: boolean) => {
    if (cfgDebounceTimerRef.current !== null) {
      window.clearTimeout(cfgDebounceTimerRef.current);
      cfgDebounceTimerRef.current = null;
    }
    const candidate = cfgFormRef.current;
    if (!candidate.namaSekolah.trim() || !candidate.tahunAjaran.trim()) {
      return;
    }
    if (silent && (!cfgDirtyRef.current || cfgSavingRef.current)) {
      return;
    }
    const saveVersion = cfgVersionRef.current;
    cfgSavingRef.current = true;
    setSavingCfg(true);
    try {
      await onUpdateConfigRef.current(candidate, { silent });
      if (cfgVersionRef.current === saveVersion) {
        cfgDirtyRef.current = false;
        setCfgDirty(false);
      }
    } catch (err) {
      console.error('Gagal menyimpan profil sekolah:', err);
    } finally {
      cfgSavingRef.current = false;
      setSavingCfg(false);
      if (cfgVersionRef.current !== saveVersion && cfgDirtyRef.current) {
        if (cfgDebounceTimerRef.current !== null) {
          window.clearTimeout(cfgDebounceTimerRef.current);
        }
        cfgDebounceTimerRef.current = window.setTimeout(() => {
          cfgDebounceTimerRef.current = null;
          void performSaveConfig(true);
        }, 1200);
      }
    }
  };

  const updateCfgField = <K extends keyof SchoolConfig>(
    key: K,
    value: SchoolConfig[K],
  ) => {
    const next = { ...cfgFormRef.current, [key]: value };
    cfgFormRef.current = next;
    setCfgForm(next);
    cfgVersionRef.current += 1;
    cfgDirtyRef.current = true;
    setCfgDirty(true);
    if (cfgDebounceTimerRef.current !== null) {
      window.clearTimeout(cfgDebounceTimerRef.current);
    }
    if (!next.namaSekolah.trim() || !next.tahunAjaran.trim()) {
      cfgDebounceTimerRef.current = null;
      return;
    }
    cfgDebounceTimerRef.current = window.setTimeout(() => {
      cfgDebounceTimerRef.current = null;
      void performSaveConfig(true);
    }, 1200);
  };

  const handleLogoFileChange = async (
    slot: 'dinas' | 'sekolah',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;
    setUploadingLogoSlot(slot);
    try {
      const dataUrl = await compressLogoImageFile(file);
      updateCfgField(
        slot === 'dinas' ? 'logoDinasDataUrl' : 'logoSekolahDataUrl',
        dataUrl,
      );
      onNotify?.(
        'success',
        slot === 'dinas'
          ? 'Logo Dinas berhasil diunggah dan dikompresi.'
          : 'Logo Sekolah berhasil diunggah dan dikompresi.',
      );
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Gagal memproses gambar logo.',
      );
    } finally {
      setUploadingLogoSlot(null);
    }
  };

  useEffect(() => {
    if (subTab !== 'sekolah' && cfgDirtyRef.current) {
      void performSaveConfig(true);
    }
  }, [subTab]);

  useEffect(() => {
    return () => {
      if (cfgDebounceTimerRef.current !== null) {
        window.clearTimeout(cfgDebounceTimerRef.current);
        cfgDebounceTimerRef.current = null;
      }
      if (
        cfgDirtyRef.current &&
        !cfgSavingRef.current &&
        cfgFormRef.current.namaSekolah.trim() &&
        cfgFormRef.current.tahunAjaran.trim()
      ) {
        void onUpdateConfigRef.current(cfgFormRef.current, { silent: true });
      }
    };
  }, []);

  const handleDownloadBackup = () => {
    const slug =
      db.config.namaSekolah
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'Sekolah';
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `Backup_SiKurma_${slug}_${dateStr}.json`;
    const { users: _omitUsers, ...cleanBackup } = db;
    const blob = new Blob([JSON.stringify(cleanBackup, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleBackupFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setRestoreError(null);
    setPendingRestore(null);
    try {
      const text = await file.text();
      const parsedJson: unknown = JSON.parse(text);
      const validated = validateAndNormalizeDatabase(parsedJson);
      setPendingRestore({
        fileName: file.name,
        fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
        state: validated,
      });
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'File JSON tidak dapat dibaca. Pastikan Anda memilih file hasil ekspor SiKurma.',
      );
    } finally {
      if (backupFileInputRef.current) {
        backupFileInputRef.current.value = '';
      }
    }
  };

  // Delete confirmation
  const [deleteDialog, setDeleteDialog] = useState<{
    kind: 'student' | 'class' | 'subject';
    id: string;
    label: string;
  } | null>(null);

  const classMap = new Map(db.classes.map((c) => [c.id, c]));
  const masterTeachers = useMemo(() => buildMasterTeacherOptions(db), [db]);
  const matchedClassTeacher = useMemo(
    () => findMasterTeacherByName(db, clsWali),
    [db, clsWali],
  );
  const matchedSubjectTeacher = useMemo(
    () => findMasterTeacherByName(db, subGuru),
    [db, subGuru],
  );

  const missingAssessmentPairs = useMemo(() => {
    const existingKeys = new Set(
      db.assessments.map((a) => `${a.classId}__${a.subjectId}`),
    );
    let missing = 0;
    for (const cls of db.classes) {
      for (const sub of db.subjects) {
        if (!existingKeys.has(`${cls.id}__${sub.id}`)) {
          missing += 1;
        }
      }
    }
    return missing;
  }, [db.assessments, db.classes, db.subjects]);

  const classAbsenOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const cls of db.classes) {
      const list = getStudentsForClass(db.students, cls.id);
      list.forEach((stu, idx) => {
        map.set(stu.id, stu.noAbsen ?? idx + 1);
      });
    }
    return map;
  }, [db.classes, db.students]);

  const orderedAllStudents = useMemo(() => {
    const byClasses = db.classes.flatMap((cls) =>
      getStudentsForClass(db.students, cls.id),
    );
    const knownClassIds = new Set(db.classes.map((c) => c.id));
    const orphans = sortStudentsByAbsen(
      db.students.filter((s) => !knownClassIds.has(s.classId)),
    );
    return [...byClasses, ...orphans];
  }, [db.classes, db.students]);

  const classStudentList = useMemo(
    () => (filterClassId ? getStudentsForClass(db.students, filterClassId) : []),
    [db.students, filterClassId],
  );

  const filteredStudents = useMemo(() => {
    const base = filterClassId ? classStudentList : orderedAllStudents;
    const q = searchStudent.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (s) =>
        s.nama.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q),
    );
  }, [classStudentList, filterClassId, orderedAllStudents, searchStudent]);

  const canReorderSelectedClass =
    Boolean(filterClassId) &&
    searchStudent.trim() === '' &&
    classStudentList.length >= 2;

  const moveStudentOrder = async (fromIdx: number, toIdx: number) => {
    if (
      !filterClassId ||
      toIdx < 0 ||
      toIdx >= classStudentList.length ||
      fromIdx === toIdx ||
      reorderingStudents
    ) {
      return;
    }
    const next = [...classStudentList];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setReorderingStudents(true);
    try {
      await onReorderClassStudents(
        filterClassId,
        next.map((s) => s.id),
      );
    } finally {
      setReorderingStudents(false);
    }
  };

  const openNewStudent = () => {
    const targetClassId = filterClassId || db.classes[0]?.id || '';
    const existing = getStudentsForClass(db.students, targetClassId);
    const hasCustomAbsen = existing.some((s) => s.noAbsen !== undefined);
    const maxAbsen = existing.reduce(
      (max, s) => Math.max(max, s.noAbsen ?? 0),
      0,
    );
    setEditingStudent(null);
    setStuNoAbsen(hasCustomAbsen ? String(maxAbsen + 1) : '');
    setStuNis('');
    setStuNisn('');
    setStuNama('');
    setStuGender('L');
    setStuClassId(targetClassId);
    setStudentModalOpen(true);
  };

  const openEditStudent = (s: Student) => {
    setEditingStudent(s);
    setStuNoAbsen(s.noAbsen !== undefined ? String(s.noAbsen) : '');
    setStuNis(s.nis);
    setStuNisn(s.nisn);
    setStuNama(s.nama);
    setStuGender(s.jenisKelamin);
    setStuClassId(s.classId);
    setStudentModalOpen(true);
  };

  const submitStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stuNama.trim() || !stuClassId) return;
    const cleanAbsen = normalizeNoAbsen(stuNoAbsen);
    if (editingStudent) {
      await onUpdateStudent(editingStudent.id, {
        noAbsen: cleanAbsen,
        nis: stuNis.trim(),
        nisn: stuNisn.trim(),
        nama: stuNama.trim(),
        jenisKelamin: stuGender,
        classId: stuClassId,
      });
    } else {
      await onAddStudent({
        ...(cleanAbsen !== undefined ? { noAbsen: cleanAbsen } : {}),
        nis: stuNis.trim(),
        nisn: stuNisn.trim(),
        nama: stuNama.trim(),
        jenisKelamin: stuGender,
        classId: stuClassId,
      });
    }
    setStudentModalOpen(false);
  };



  const openNewClass = () => {
    setEditingClass(null);
    setClsNama('');
    setClsTingkat('VII');
    setClsFase(db.config.faseDefault);
    setClsWali('');
    setClsNipWali('');
    setClassModalOpen(true);
  };

  const openEditClass = (c: Classroom) => {
    setEditingClass(c);
    setClsNama(c.nama);
    setClsTingkat(c.tingkat);
    setClsFase(c.fase);
    setClsWali(c.waliKelas);
    setClsNipWali(c.nipWaliKelas ?? '');
    setClassModalOpen(true);
  };

  const submitClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clsNama.trim()) return;
    const cleanNipWali = normalizeNipValue(clsNipWali);
    if (editingClass) {
      await onUpdateClass(editingClass.id, {
        nama: clsNama.trim(),
        tingkat: clsTingkat.trim(),
        fase: clsFase.trim(),
        waliKelas: clsWali.trim() || '-',
        nipWaliKelas: cleanNipWali,
      });
    } else {
      await onAddClass({
        nama: clsNama.trim(),
        tingkat: clsTingkat.trim(),
        fase: clsFase.trim(),
        waliKelas: clsWali.trim() || '-',
        nipWaliKelas: cleanNipWali,
      });
    }
    setClassModalOpen(false);
  };

  const openNewSubject = () => {
    setEditingSubject(null);
    setSubKode('');
    setSubNama('');
    setSubGuru('');
    setSubNip('');
    setSubKktp(75);
    setSubBobotF(30);
    setSubBobotLm(30);
    setSubBobotPts(20);
    setSubBobotSas(20);
    setSubjectModalOpen(true);
  };

  const openEditSubject = (sub: Subject) => {
    setEditingSubject(sub);
    setSubKode(sub.kode);
    setSubNama(sub.nama);
    setSubGuru(sub.guruPengampu);
    setSubNip(sub.nipGuru);
    setSubKktp(sub.kktp);
    setSubBobotF(sub.bobotFormatif);
    setSubBobotLm(sub.bobotSumatifLM);
    setSubBobotPts(sub.bobotSumatifTengah ?? 0);
    setSubBobotSas(sub.bobotSumatifAkhir);
    setSubjectModalOpen(true);
  };

  const submitSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subNama.trim()) return;
    const clampWeight = (val: number) =>
      Math.max(0, Math.min(100, Number.isFinite(val) ? val : 0));
    const payload = {
      kode: subKode.trim() || subNama.slice(0, 3).toUpperCase(),
      nama: subNama.trim(),
      guruPengampu: subGuru.trim() || '-',
      nipGuru: normalizeNipValue(subNip),
      kktp: clampWeight(subKktp),
      bobotFormatif: clampWeight(subBobotF),
      bobotSumatifLM: clampWeight(subBobotLm),
      bobotSumatifTengah: clampWeight(subBobotPts),
      bobotSumatifAkhir: clampWeight(subBobotSas),
    };
    if (editingSubject) {
      await onUpdateSubject(editingSubject.id, payload);
    } else {
      await onAddSubject(payload);
    }
    setSubjectModalOpen(false);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="hidden sm:flex w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-xs items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Master Data Kurikulum &amp; Siswa
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Kelola daftar siswa resmi per kelas, mata pelajaran, guru pengampu, dan KKTP.
            </p>
          </div>
        </div>

        <div className="flex overflow-x-auto no-scrollbar sm:inline-flex sm:flex-wrap items-center gap-1 p-1 bg-white border border-slate-200/90 rounded-xl shadow-2xs self-start sm:self-auto w-full sm:w-auto max-w-full">
          {(
            [
              ['siswa', 'Siswa per Kelas'],
              ['kelas', 'Data Kelas'],
              ['mapel', 'Mata Pelajaran & Guru'],
              ['kegiatan', 'Kokurikuler & Ekstra'],
              ['users', 'Data Guru & Akun'],
              ['sekolah', 'Profil Sekolah'],
              ['backup', 'Backup & Pulihkan'],
            ] as Array<[MasterSubTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                subTab === id
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: MASTER SISWA */}
      {subTab === 'siswa' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Filter Kelas
                </label>
                <select
                  value={filterClassId}
                  onChange={(e) => setFilterClassId(e.target.value)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="">Semua Kelas ({db.students.length})</option>
                  {db.classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      Kelas {cls.nama} (
                      {db.students.filter((s) => s.classId === cls.id).length}{' '}
                      siswa)
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:min-w-[220px]">
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Cari Nama / NIS / NISN
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchStudent}
                    onChange={(e) => setSearchStudent(e.target.value)}
                    placeholder="Ketik nama siswa..."
                    className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Ekspor</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>

                {exportMenuOpen && (
                  <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30">
                    <button
                      type="button"
                      onClick={() => {
                        exportStudentsXLSX(
                          db.students,
                          db.classes,
                          filterClassId,
                        );
                        setExportMenuOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-teal-700 shrink-0" />
                      <div>
                        <p className="font-medium text-slate-900">
                          Ekspor Excel (.xlsx)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {filterClassId
                            ? `Hanya Kelas ${classMap.get(filterClassId)?.nama ?? ''}`
                            : 'Semua kelas (sheet per kelas)'}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const headers = ['No', 'NIS', 'NISN', 'Nama Siswa', 'L/P', 'Kelas'];
                        const rows = filteredStudents.map((s, idx) => [
                          classAbsenOrderMap.get(s.id) ?? idx + 1,
                          s.nis,
                          s.nisn,
                          s.nama,
                          s.jenisKelamin,
                          classMap.get(s.classId)?.nama ?? '-',
                        ]);
                        exportToCSV('Master_Data_Siswa.csv', headers, rows);
                        setExportMenuOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <Download className="w-4 h-4 text-slate-500 shrink-0" />
                      <div>
                        <p className="font-medium text-slate-900">
                          Ekspor CSV (.csv)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Format teks dipisah koma
                        </p>
                      </div>
                    </button>

                    <div className="my-1 border-t border-slate-200" />

                    <button
                      type="button"
                      onClick={() => {
                        downloadStudentTemplateXLSX(db.classes);
                        setExportMenuOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-amber-600 shrink-0" />
                      <div>
                        <p className="font-medium text-slate-900">
                          Unduh Template Impor (.xlsx)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Format siap isi beserta panduan
                        </p>
                      </div>
                    </button>
                  </div>
                )}
              </div>

              {filterClassId && classStudentList.length >= 2 && (
                <button
                  type="button"
                  disabled={reorderingStudents}
                  onClick={async () => {
                    setReorderingStudents(true);
                    try {
                      await onSortClassStudentsAZ(filterClassId);
                    } finally {
                      setReorderingStudents(false);
                    }
                  }}
                  title="Urutkan ulang nomor absen siswa kelas ini sesuai abjad nama (A–Z)"
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <ArrowUpDown className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>Urutkan Absen (A–Z)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setBulkModalOpen(true)}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Impor Excel</span>
              </button>

              <button
                type="button"
                onClick={openNewStudent}
                className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tambah Siswa</span>
              </button>
            </div>
          </div>

          {/* Mobile Student Cards (< md) */}
          <div className="md:hidden bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {filteredStudents.length === 0 ? (
              <div className="py-10 px-4 text-center text-sm text-slate-500">
                Belum ada data siswa pada filter ini.
              </div>
            ) : (
              filteredStudents.map((stu, idx) => (
                <div
                  key={stu.id}
                  className="px-4 py-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      <span className="font-mono text-xs text-slate-400 mr-1.5 tabular-nums">
                        {classAbsenOrderMap.get(stu.id) ?? idx + 1}.
                      </span>
                      {stu.nama}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums truncate">
                      {classMap.get(stu.classId)?.nama ?? '-'} · {stu.jenisKelamin} · NIS{' '}
                      {stu.nis || '—'}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {canReorderSelectedClass && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0 || reorderingStudents}
                          onClick={() => moveStudentOrder(idx, idx - 1)}
                          className="min-w-[36px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg disabled:opacity-30"
                          title="Geser absen ke atas"
                          aria-label={`Geser ${stu.nama} ke atas`}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={
                            idx === filteredStudents.length - 1 ||
                            reorderingStudents
                          }
                          onClick={() => moveStudentOrder(idx, idx + 1)}
                          className="min-w-[36px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg disabled:opacity-30"
                          title="Geser absen ke bawah"
                          aria-label={`Geser ${stu.nama} ke bawah`}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditStudent(stu)}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg active:bg-slate-100"
                      title="Edit siswa"
                      aria-label={`Edit ${stu.nama}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteDialog({
                          kind: 'student',
                          id: stu.id,
                          label: stu.nama,
                        })
                      }
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-red-600 rounded-lg active:bg-red-50"
                      title="Hapus siswa"
                      aria-label={`Hapus ${stu.nama}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-24 text-center">No. Absen</th>
                    <th className="py-3 px-4">NIS</th>
                    <th className="py-3 px-4">NISN</th>
                    <th className="py-3 px-4">Nama Lengkap Siswa</th>
                    <th className="py-3 px-4 text-center">L/P</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-10 text-center text-slate-500"
                      >
                        Belum ada data siswa pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((stu, idx) => (
                      <tr
                        key={stu.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-2.5 px-4 text-center font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1">
                            {canReorderSelectedClass && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0 || reorderingStudents}
                                  onClick={() => moveStudentOrder(idx, idx - 1)}
                                  className="p-0.5 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-100 disabled:opacity-25 disabled:pointer-events-none"
                                  title="Naikkan urutan absen"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    idx === filteredStudents.length - 1 ||
                                    reorderingStudents
                                  }
                                  onClick={() => moveStudentOrder(idx, idx + 1)}
                                  className="p-0.5 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-100 disabled:opacity-25 disabled:pointer-events-none"
                                  title="Turunkan urutan absen"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <span className="min-w-[20px] font-medium text-slate-700">
                              {classAbsenOrderMap.get(stu.id) ?? idx + 1}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {stu.nis || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {stu.nisn || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {stu.nama}
                        </td>
                        <td className="py-2.5 px-4 text-center text-xs text-slate-600">
                          {stu.jenisKelamin}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium text-slate-700">
                          {classMap.get(stu.classId)?.nama ?? '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditStudent(stu)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                            title="Edit siswa"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteDialog({
                                kind: 'student',
                                id: stu.id,
                                label: stu.nama,
                              })
                            }
                            className="p-1.5 text-slate-500 hover:text-red-600 rounded-md hover:bg-red-50 ml-1"
                            title="Hapus siswa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DATA KELAS */}
      {subTab === 'kelas' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openNewClass}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Kelas</span>
            </button>
          </div>

          {/* Mobile Class Cards */}
          <div className="md:hidden bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {db.classes.map((cls) => {
              const count = db.students.filter((s) => s.classId === cls.id).length;
              return (
                <div key={cls.id} className="px-4 py-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Kelas {cls.nama} ·{' '}
                      <span className="font-normal text-slate-600">
                        {cls.tingkat} ({cls.fase})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      Wali: {cls.waliKelas}
                      {cls.nipWaliKelas ? ` (NIP ${cls.nipWaliKelas})` : ''} · {count} siswa
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditClass(cls)}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg active:bg-slate-100"
                      title="Edit kelas"
                      aria-label={`Edit Kelas ${cls.nama}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteDialog({
                          kind: 'class',
                          id: cls.id,
                          label: `Kelas ${cls.nama}`,
                        })
                      }
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-red-600 rounded-lg active:bg-red-50"
                      title="Hapus kelas"
                      aria-label={`Hapus Kelas ${cls.nama}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-5">Nama Kelas</th>
                  <th className="py-3 px-4">Tingkat</th>
                  <th className="py-3 px-4">Fase Kurikulum Merdeka</th>
                  <th className="py-3 px-4">Wali Kelas</th>
                  <th className="py-3 px-4 text-right">Jumlah Siswa</th>
                  <th className="py-3 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {db.classes.map((cls) => {
                  const count = db.students.filter(
                    (s) => s.classId === cls.id,
                  ).length;
                  return (
                    <tr key={cls.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-semibold text-slate-900">
                        Kelas {cls.nama}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{cls.tingkat}</td>
                      <td className="py-3 px-4 text-slate-600">{cls.fase}</td>
                      <td className="py-3 px-4 text-slate-700">
                        <div>{cls.waliKelas}</div>
                        {cls.nipWaliKelas && (
                          <div className="text-[11px] font-mono text-slate-400">
                            NIP {cls.nipWaliKelas}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {count}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditClass(cls)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                          title="Edit kelas"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteDialog({
                              kind: 'class',
                              id: cls.id,
                              label: `Kelas ${cls.nama}`,
                            })
                          }
                          className="p-1.5 text-slate-500 hover:text-red-600 rounded-md hover:bg-red-50 ml-1"
                          title="Hapus kelas"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: MATA PELAJARAN & GURU */}
      {subTab === 'mapel' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Urutan mata pelajaran di tabel ini otomatis berlaku pada Beranda, Input Nilai, Katrol Nilai, dan kolom Leger Nilai.
            </p>
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
              {missingAssessmentPairs > 0 && (
                <button
                  type="button"
                  disabled={reorderingSubjects}
                  onClick={async () => {
                    setReorderingSubjects(true);
                    try {
                      await onSyncMissingAssessments();
                    } finally {
                      setReorderingSubjects(false);
                    }
                  }}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                >
                  <span>Lengkapi Penilaian Kosong ({missingAssessmentPairs})</span>
                </button>
              )}
              <button
                type="button"
                disabled={reorderingSubjects || db.subjects.length < 2}
                onClick={async () => {
                  const sorted = sortSubjectsByCurriculum(db.subjects);
                  const orderedIds = sorted.map((s) => s.id);
                  setReorderingSubjects(true);
                  try {
                    await onReorderSubjects(
                      orderedIds,
                      'Mata pelajaran diurutkan sesuai struktur Kurikulum Merdeka.',
                    );
                  } finally {
                    setReorderingSubjects(false);
                  }
                }}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <ArrowUpDown className="w-4 h-4 text-teal-700" />
                <span>Urutkan Standar Kurikulum</span>
              </button>
              <button
                type="button"
                onClick={openNewSubject}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Mata Pelajaran</span>
              </button>
            </div>
          </div>

          {/* Mobile Subject Cards (< md) */}
          <div className="md:hidden bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {db.subjects.map((sub, idx) => {
              const moveSubjectMobile = async (fromIdx: number, toIdx: number) => {
                if (
                  toIdx < 0 ||
                  toIdx >= db.subjects.length ||
                  fromIdx === toIdx ||
                  reorderingSubjects
                ) {
                  return;
                }
                const next = [...db.subjects];
                const [moved] = next.splice(fromIdx, 1);
                next.splice(toIdx, 0, moved);
                setReorderingSubjects(true);
                try {
                  await onReorderSubjects(next.map((s) => s.id));
                } finally {
                  setReorderingSubjects(false);
                }
              };

              return (
                <div key={sub.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        <span className="font-mono text-xs text-slate-500 mr-1.5">
                          {idx + 1}. {sub.kode}
                        </span>
                        · {sub.nama}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {sub.guruPengampu}
                        {sub.nipGuru ? ` · NIP ${sub.nipGuru}` : ''}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                        KKTP {sub.kktp} · Bobot F {sub.bobotFormatif}% / LM{' '}
                        {sub.bobotSumatifLM}% / PTS {sub.bobotSumatifTengah ?? 0}% / SAS{' '}
                        {sub.bobotSumatifAkhir}%
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0 || reorderingSubjects}
                        onClick={() => moveSubjectMobile(idx, idx - 1)}
                        className="min-w-[44px] min-h-[40px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-600 disabled:opacity-30"
                        aria-label="Geser ke atas"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === db.subjects.length - 1 || reorderingSubjects}
                        onClick={() => moveSubjectMobile(idx, idx + 1)}
                        className="min-w-[44px] min-h-[40px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-600 disabled:opacity-30"
                        aria-label="Geser ke bawah"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditSubject(sub)}
                        className="min-w-[44px] min-h-[40px] flex items-center justify-center text-slate-600 rounded-lg hover:bg-slate-100"
                        aria-label={`Edit ${sub.nama}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteDialog({
                            kind: 'subject',
                            id: sub.id,
                            label: sub.nama,
                          })
                        }
                        className="min-w-[44px] min-h-[40px] flex items-center justify-center text-red-600 rounded-lg hover:bg-red-50"
                        aria-label={`Hapus ${sub.nama}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-32">Urutan</th>
                    <th className="py-3 px-4">Kode</th>
                    <th className="py-3 px-4">Mata Pelajaran</th>
                    <th className="py-3 px-4">Guru Pengampu</th>
                    <th className="py-3 px-4 text-right">KKTP</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Bobot F / LM / PTS / SAS</th>
                    <th className="py-3 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {db.subjects.map((sub, idx) => {
                    const moveSubject = async (fromIdx: number, toIdx: number) => {
                      if (
                        toIdx < 0 ||
                        toIdx >= db.subjects.length ||
                        fromIdx === toIdx ||
                        reorderingSubjects
                      ) {
                        return;
                      }
                      const next = [...db.subjects];
                      const [moved] = next.splice(fromIdx, 1);
                      next.splice(toIdx, 0, moved);
                      setReorderingSubjects(true);
                      try {
                        await onReorderSubjects(next.map((s) => s.id));
                      } finally {
                        setReorderingSubjects(false);
                      }
                    };

                    const isDragTarget =
                      dragOverSubjectId === sub.id && draggedSubjectId !== sub.id;

                    return (
                      <tr
                        key={sub.id}
                        draggable={!reorderingSubjects}
                        onDragStart={(e) => {
                          setDraggedSubjectId(sub.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverSubjectId !== sub.id) {
                            setDragOverSubjectId(sub.id);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverSubjectId === sub.id) {
                            setDragOverSubjectId(null);
                          }
                        }}
                        onDrop={async (e) => {
                          e.preventDefault();
                          const sourceId = draggedSubjectId;
                          setDraggedSubjectId(null);
                          setDragOverSubjectId(null);
                          if (!sourceId || sourceId === sub.id) return;
                          const fromIdx = db.subjects.findIndex(
                            (s) => s.id === sourceId,
                          );
                          const toIdx = idx;
                          if (fromIdx !== -1) {
                            await moveSubject(fromIdx, toIdx);
                          }
                        }}
                        onDragEnd={() => {
                          setDraggedSubjectId(null);
                          setDragOverSubjectId(null);
                        }}
                        className={`transition-colors ${
                          draggedSubjectId === sub.id
                            ? 'opacity-50 bg-slate-50'
                            : isDragTarget
                              ? 'bg-teal-50/70'
                              : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span
                              className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 p-0.5"
                              title="Seret untuk mengubah urutan"
                            >
                              <GripVertical className="w-4 h-4" />
                            </span>
                            <span className="font-mono text-xs font-medium text-slate-500 tabular-nums w-5 text-center">
                              {idx + 1}
                            </span>
                            <button
                              type="button"
                              disabled={idx === 0 || reorderingSubjects}
                              onClick={() => moveSubject(idx, idx - 1)}
                              className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none"
                              title="Geser ke atas"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                idx === db.subjects.length - 1 ||
                                reorderingSubjects
                              }
                              onClick={() => moveSubject(idx, idx + 1)}
                              className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none"
                              title="Geser ke bawah"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700">
                          {sub.kode}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {sub.nama}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          <div>{sub.guruPengampu}</div>
                          {sub.nipGuru && (
                            <div className="text-xs font-mono text-slate-400">
                              NIP {sub.nipGuru}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {sub.kktp}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {sub.bobotFormatif}% / {sub.bobotSumatifLM}% /{' '}
                          {sub.bobotSumatifTengah ?? 0}% / {sub.bobotSumatifAkhir}%
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditSubject(sub)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                            title="Edit mata pelajaran"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteDialog({
                                kind: 'subject',
                                id: sub.id,
                                label: sub.nama,
                              })
                            }
                            className="p-1.5 text-slate-500 hover:text-red-600 rounded-md hover:bg-red-50 ml-1"
                            title="Hapus mata pelajaran"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PROFIL SEKOLAH & KOP SURAT */}
      {subTab === 'sekolah' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await performSaveConfig(false);
          }}
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-4xl space-y-6"
        >
          <div className="space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Identitas Sekolah & Periode Kurikulum
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Satuan Pendidikan
                </label>
                <input
                  type="text"
                  required
                  value={cfgForm.namaSekolah}
                  onChange={(e) => updateCfgField('namaSekolah', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  NPSN
                </label>
                <input
                  type="text"
                  value={cfgForm.npsn}
                  onChange={(e) => updateCfgField('npsn', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kota / Kabupaten (Titimangsa Cetak)
                </label>
                <input
                  type="text"
                  value={cfgForm.kota ?? ''}
                  onChange={(e) => updateCfgField('kota', e.target.value)}
                  placeholder="Contoh: Sidoarjo"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tahun Ajaran
                </label>
                <input
                  type="text"
                  required
                  value={cfgForm.tahunAjaran}
                  onChange={(e) => updateCfgField('tahunAjaran', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Semester Aktif
                </label>
                <select
                  value={cfgForm.semester}
                  onChange={(e) =>
                    updateCfgField(
                      'semester',
                      e.target.value as 'Ganjil' | 'Genap',
                    )
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Fase Default
                </label>
                <input
                  type="text"
                  value={cfgForm.faseDefault}
                  onChange={(e) => updateCfgField('faseDefault', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="hidden sm:block" />

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={cfgForm.kepalaSekolah}
                  onChange={(e) => updateCfgField('kepalaSekolah', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={cfgForm.nipKepalaSekolah ?? ''}
                  onChange={(e) =>
                    updateCfgField('nipKepalaSekolah', e.target.value)
                  }
                  placeholder="196905141994121002"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Waka Urusan Kurikulum
                </label>
                <input
                  type="text"
                  value={cfgForm.wakaKurikulum}
                  onChange={(e) => updateCfgField('wakaKurikulum', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  NIP Waka Kurikulum
                </label>
                <input
                  type="text"
                  value={cfgForm.nipWakaKurikulum ?? ''}
                  onChange={(e) =>
                    updateCfgField('nipWakaKurikulum', e.target.value)
                  }
                  placeholder="198904122019031004"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Bagian Kop Surat Resmi & Logo Instansi */}
          <div className="space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Kop Surat Resmi & Logo Instansi
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Digunakan otomatis pada cetak Rapor PTS, Daftar Nilai, Leger, Jurnal Mengajar, Modul Ajar, dan Paket Soal (Word & PDF).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Baris Instansi 1 (Pemerintah Daerah / Yayasan)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={cfgForm.kopInstansi1 ?? ''}
                  onChange={(e) => updateCfgField('kopInstansi1', e.target.value)}
                  placeholder="Contoh: PEMERINTAH KABUPATEN SIDOARJO"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Baris Instansi 2 (Dinas / Kementerian)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={cfgForm.kopInstansi2 ?? ''}
                  onChange={(e) => updateCfgField('kopInstansi2', e.target.value)}
                  placeholder="Contoh: DINAS PENDIDIKAN DAN KEBUDAYAAN"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alamat Lengkap Sekolah (untuk Kop Surat)
                </label>
                <input
                  type="text"
                  maxLength={220}
                  value={cfgForm.kopAlamat ?? ''}
                  onChange={(e) => updateCfgField('kopAlamat', e.target.value)}
                  placeholder="Contoh: Jl. Pendidikan No. 10, Kec. Taman, Kab. Sidoarjo 61257"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kontak Kop Surat (Telepon, Email, Laman / Kode Pos)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={cfgForm.kopKontak ?? ''}
                  onChange={(e) => updateCfgField('kopKontak', e.target.value)}
                  placeholder="Contoh: Telp. (031) 8921234 · Email: info@smpn1.sch.id · Laman: smpn1.sch.id"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            {/* Unggah Logo Dinas & Logo Sekolah */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Logo Dinas (Kiri) */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Logo Dinas / Kabupaten (Kiri)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      PNG transparan, JPG, WebP, atau SVG (otomatis dikompresi).
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
                    {isValidLogoDataUrl(cfgForm.logoDinasDataUrl) ? (
                      <img
                        src={cfgForm.logoDinasDataUrl}
                        alt="Logo Dinas"
                        className="max-w-full max-h-full object-contain p-1"
                      />
                    ) : (
                      <ImagePlus className="w-6 h-6 text-slate-300" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={logoDinasInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(e) => void handleLogoFileChange('dinas', e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingLogoSlot === 'dinas'}
                      onClick={() => logoDinasInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingLogoSlot === 'dinas'
                          ? 'Memproses...'
                          : isValidLogoDataUrl(cfgForm.logoDinasDataUrl)
                            ? 'Ganti Logo'
                            : 'Unggah Logo'}
                      </span>
                    </button>

                    {isValidLogoDataUrl(cfgForm.logoDinasDataUrl) && (
                      <button
                        type="button"
                        onClick={() => updateCfgField('logoDinasDataUrl', '')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Logo Sekolah (Kanan) */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Logo Sekolah (Kanan)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      PNG transparan, JPG, WebP, atau SVG (otomatis dikompresi).
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
                    {isValidLogoDataUrl(cfgForm.logoSekolahDataUrl) ? (
                      <img
                        src={cfgForm.logoSekolahDataUrl}
                        alt="Logo Sekolah"
                        className="max-w-full max-h-full object-contain p-1"
                      />
                    ) : (
                      <ImagePlus className="w-6 h-6 text-slate-300" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={logoSekolahInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(e) => void handleLogoFileChange('sekolah', e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingLogoSlot === 'sekolah'}
                      onClick={() => logoSekolahInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingLogoSlot === 'sekolah'
                          ? 'Memproses...'
                          : isValidLogoDataUrl(cfgForm.logoSekolahDataUrl)
                            ? 'Ganti Logo'
                            : 'Unggah Logo'}
                      </span>
                    </button>

                    {isValidLogoDataUrl(cfgForm.logoSekolahDataUrl) && (
                      <button
                        type="button"
                        onClick={() => updateCfgField('logoSekolahDataUrl', '')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Pratinjau Langsung Kop Surat Resmi */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">
                Pratinjau Kop Surat Resmi
              </p>
              <div className="bg-white border border-slate-300 rounded-xl p-4 sm:p-5 shadow-2xs">
                <KopSuratHeader config={cfgForm} className="!mb-0" />
              </div>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
            <span className="text-xs text-slate-500">
              {savingCfg
                ? 'Menyimpan perubahan profil & kop surat sekolah...'
                : cfgDirty
                  ? 'Perubahan belum tersimpan (otomatis menyimpan...)'
                  : 'Semua perubahan profil & kop surat tersimpan otomatis'}
            </span>
            <button
              type="submit"
              disabled={savingCfg}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {savingCfg
                ? 'Menyimpan...'
                : cfgDirty
                  ? 'Simpan Profil Sekolah'
                  : 'Tersimpan Otomatis'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'kegiatan' && (
        <ActivityMasterTab
          db={db}
          onSaveProgram={onSaveActivityProgram}
          onDeleteProgram={onDeleteActivityProgram}
          onUpdateUser={onUpdateUser}
          onNotify={onNotify}
        />
      )}

      {/* TAB 4: MASTER DATA GURU & AKUN PENGGUNA */}
      {subTab === 'users' && (
        <UserManagementTab
          db={db}
          users={db.users ?? []}
          currentUser={currentUser}
          onUpdateConfig={onUpdateConfig}
          onCreateUser={onCreateUser}
          onUpdateUser={onUpdateUser}
          onDeleteUser={onDeleteUser}
          onSyncTeachers={onSyncTeachers}
        />
      )}

      {/* TAB 5: BACKUP & PULIHKAN DATA */}
      {subTab === 'backup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0 text-teal-700">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Ekspor Backup Lengkap (.json)
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Simpan seluruh profil sekolah, kelas, master siswa, mata pelajaran, komponen penilaian, nilai formatif & sumatif, serta riwayat katrol menjadi satu file backup.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              <div>
                <p className="text-[11px] font-medium text-slate-500">Kelas</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {db.classes.length}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500">Siswa</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {db.students.length}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500">Mapel</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {db.subjects.length}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500">Catatan Nilai</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {db.grades.length}
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              Gunakan fitur ini untuk memindahkan data yang sudah diinput di Google AI Studio ke domain Vercel Anda, atau sebagai cadangan berkala sebelum tutup semester.
            </div>

            <div>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Unduh File Backup (.json)</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 text-amber-700">
                <FileJson className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Pulihkan Data dari File Backup
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Unggah file <span className="font-mono text-slate-700">.json</span> hasil ekspor SiKurma untuk memuat seluruh siswa dan nilai pada perangkat atau situs ini.
                </p>
              </div>
            </div>

            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => handleBackupFileSelected(e.target.files?.[0])}
              className="hidden"
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingBackup(true);
              }}
              onDragLeave={() => setIsDraggingBackup(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingBackup(false);
                handleBackupFileSelected(e.dataTransfer.files?.[0]);
              }}
              onClick={() => backupFileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                isDraggingBackup
                  ? 'border-teal-600 bg-teal-50/50'
                  : 'border-slate-300 hover:border-teal-600 hover:bg-slate-50/70'
              }`}
            >
              <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">
                Klik untuk memilih file backup <span className="font-mono">.json</span>
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Atau seret dan lepaskan file ke area ini
              </p>
            </div>

            {restoreError && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{restoreError}</span>
              </div>
            )}

            {pendingRestore && (
              <div className="border border-teal-200 bg-teal-50/40 rounded-xl p-4 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-teal-800">
                      Pratinjau File Backup Siap Dipulihkan
                    </p>
                    <p className="text-xs font-mono text-slate-600 mt-0.5 break-all">
                      {pendingRestore.fileName} ({pendingRestore.fileSizeKb} KB)
                    </p>
                  </div>
                </div>

                <div className="text-xs text-slate-700 space-y-1">
                  <p>
                    <span className="text-slate-500">Sekolah:</span>{' '}
                    <span className="font-semibold text-slate-900">
                      {pendingRestore.state.config.namaSekolah}
                    </span>
                  </p>
                  <p>
                    <span className="text-slate-500">Periode:</span>{' '}
                    <span className="font-medium">
                      {pendingRestore.state.config.tahunAjaran} · Semester {pendingRestore.state.config.semester}
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-white border border-slate-200 rounded-lg p-3">
                  <div>
                    <p className="text-[11px] text-slate-500">Kelas</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {pendingRestore.state.classes.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Siswa</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {pendingRestore.state.students.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Mapel</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {pendingRestore.state.subjects.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Catatan Nilai</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {pendingRestore.state.grades.length}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPendingRestore(null)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => setRestoreConfirmOpen(true)}
                    className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
                  >
                    {restoring ? 'Memulihkan...' : 'Pulihkan Sekarang'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT STUDENT */}
      <Modal
        open={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        title={editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
      >
        <form onSubmit={submitStudent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                No. Absen (Opsional)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={stuNoAbsen}
                onChange={(e) => setStuNoAbsen(e.target.value)}
                placeholder="Otomatis A–Z"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                NIS
              </label>
              <input
                type="text"
                value={stuNis}
                onChange={(e) => setStuNis(e.target.value)}
                placeholder="26021"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                NISN
              </label>
              <input
                type="text"
                value={stuNisn}
                onChange={(e) => setStuNisn(e.target.value)}
                placeholder="013450xxxx"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lengkap Siswa
            </label>
            <input
              type="text"
              required
              value={stuNama}
              onChange={(e) => setStuNama(e.target.value)}
              placeholder="Contoh: Ahmad Maulana"
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jenis Kelamin
              </label>
              <select
                value={stuGender}
                onChange={(e) => setStuGender(e.target.value as 'L' | 'P')}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kelas
              </label>
              <select
                value={stuClassId}
                onChange={(e) => setStuClassId(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {db.classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    Kelas {cls.nama}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setStudentModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      <StudentImportModal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        classes={db.classes}
        existingStudents={db.students}
        defaultClassId={filterClassId || db.classes[0]?.id || ''}
        onImport={onBulkAddStudents}
      />

      {/* MODAL: ADD / EDIT CLASS */}
      <Modal
        open={classModalOpen}
        onClose={() => setClassModalOpen(false)}
        title={editingClass ? 'Edit Kelas' : 'Tambah Rombongan Belajar'}
      >
        <form onSubmit={submitClass} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Kelas
              </label>
              <input
                type="text"
                required
                value={clsNama}
                onChange={(e) => setClsNama(e.target.value)}
                placeholder="Contoh: IX-A"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tingkat
              </label>
              <input
                type="text"
                value={clsTingkat}
                onChange={(e) => setClsTingkat(e.target.value)}
                placeholder="VII / VIII / IX / X"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Fase Kurikulum Merdeka
            </label>
            <input
              type="text"
              value={clsFase}
              onChange={(e) => setClsFase(e.target.value)}
              placeholder="Fase D"
              className="w-full sm:w-1/2 min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pilih Wali Kelas dari Master Data Guru
              </label>
              <select
                value={
                  masterTeachers.some(
                    (t) => t.key === normalizeTeacherName(clsWali),
                  )
                    ? normalizeTeacherName(clsWali)
                    : ''
                }
                onChange={(e) => {
                  const picked = masterTeachers.find((t) => t.key === e.target.value);
                  if (picked) {
                    setClsWali(picked.nama);
                    setClsNipWali(picked.nip);
                  }
                }}
                className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">— Pilih dari Master Guru (otomatis isi Nama &amp; NIP) —</option>
                {masterTeachers.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.nama}
                    {t.nip ? ` · NIP ${t.nip}` : ''} ({t.badge})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Wali Kelas
                </label>
                <input
                  type="text"
                  value={clsWali}
                  onChange={(e) => setClsWali(e.target.value)}
                  placeholder="Nama wali kelas"
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  NIP Wali Kelas
                </label>
                <input
                  type="text"
                  value={clsNipWali}
                  onChange={(e) => setClsNipWali(e.target.value)}
                  placeholder="198607152014022003 (opsional)"
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            {matchedClassTeacher &&
              matchedClassTeacher.nip &&
              normalizeNipValue(clsNipWali) !== matchedClassTeacher.nip && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                  <span>
                    NIP di Master Guru: <strong className="font-mono">{matchedClassTeacher.nip}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setClsNipWali(matchedClassTeacher.nip)}
                    className="font-semibold text-teal-700 hover:underline shrink-0"
                  >
                    Samakan NIP
                  </button>
                </div>
              )}
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ADD / EDIT SUBJECT */}
      <Modal
        open={subjectModalOpen}
        onClose={() => setSubjectModalOpen(false)}
        title={
          editingSubject
            ? 'Edit Mata Pelajaran & Bobot'
            : 'Tambah Mata Pelajaran'
        }
      >
        <form onSubmit={submitSubject} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kode
              </label>
              <input
                type="text"
                value={subKode}
                onChange={(e) => setSubKode(e.target.value)}
                placeholder="MAT"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Mata Pelajaran
              </label>
              <input
                type="text"
                required
                value={subNama}
                onChange={(e) => setSubNama(e.target.value)}
                placeholder="Informatika"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pilih Guru Pengampu dari Master Data Guru
              </label>
              <select
                value={
                  masterTeachers.some(
                    (t) => t.key === normalizeTeacherName(subGuru),
                  )
                    ? normalizeTeacherName(subGuru)
                    : ''
                }
                onChange={(e) => {
                  const picked = masterTeachers.find((t) => t.key === e.target.value);
                  if (picked) {
                    setSubGuru(picked.nama);
                    setSubNip(picked.nip);
                  }
                }}
                className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">— Pilih dari Master Guru (otomatis isi Nama &amp; NIP) —</option>
                {masterTeachers.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.nama}
                    {t.nip ? ` · NIP ${t.nip}` : ''} ({t.badge})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Guru Pengampu
                </label>
                <input
                  type="text"
                  value={subGuru}
                  onChange={(e) => setSubGuru(e.target.value)}
                  placeholder="Nama guru"
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  NIP Guru (opsional)
                </label>
                <input
                  type="text"
                  value={subNip}
                  onChange={(e) => setSubNip(e.target.value)}
                  placeholder="198208172009021005"
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            {matchedSubjectTeacher &&
              matchedSubjectTeacher.nip &&
              normalizeNipValue(subNip) !== matchedSubjectTeacher.nip && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                  <span>
                    NIP di Master Guru: <strong className="font-mono">{matchedSubjectTeacher.nip}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSubNip(matchedSubjectTeacher.nip)}
                    className="font-semibold text-teal-700 hover:underline shrink-0"
                  >
                    Samakan NIP
                  </button>
                </div>
              )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              KKTP (Kriteria Ketercapaian Tujuan Pembelajaran)
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              value={subKktp}
              onChange={(e) => setSubKktp(Number(e.target.value))}
              className="w-full sm:w-36 min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Bobot Penilaian (%)
              </span>
              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    subBobotF + subBobotLm + subBobotPts + subBobotSas === 100
                      ? 'text-teal-700'
                      : 'text-amber-700'
                  }`}
                >
                  Total: {subBobotF + subBobotLm + subBobotPts + subBobotSas}%
                </span>
                {(subBobotF + subBobotLm + subBobotPts + subBobotSas !== 100 ||
                  subBobotPts === 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubBobotF(30);
                      setSubBobotLm(30);
                      setSubBobotPts(20);
                      setSubBobotSas(20);
                    }}
                    className="text-[11px] font-medium text-teal-700 hover:underline"
                  >
                    Set 30/30/20/20
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Formatif (%)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={subBobotF}
                  onChange={(e) => setSubBobotF(Number(e.target.value))}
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
                  value={subBobotLm}
                  onChange={(e) => setSubBobotLm(Number(e.target.value))}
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
                  value={subBobotPts}
                  onChange={(e) => setSubBobotPts(Number(e.target.value))}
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
                  value={subBobotSas}
                  onChange={(e) => setSubBobotSas(Number(e.target.value))}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            {subBobotF + subBobotLm + subBobotPts + subBobotSas !== 100 && (
              <p className="text-[11px] text-amber-700 leading-snug">
                Disarankan total bobot 100%. Jika berbeda, perhitungan nilai akhir otomatis dinormalisasi secara proporsional.
              </p>
            )}
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSubjectModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteDialog)}
        title="Konfirmasi Hapus Data"
        message={`Apakah Anda yakin ingin menghapus "${deleteDialog?.label ?? ''}"? Data nilai terkait juga akan ikut dihapus.`}
        confirmLabel="Hapus Permanen"
        danger
        onCancel={() => setDeleteDialog(null)}
        onConfirm={async () => {
          if (!deleteDialog) return;
          if (deleteDialog.kind === 'student') {
            await onDeleteStudent(deleteDialog.id);
          } else if (deleteDialog.kind === 'class') {
            await onDeleteClass(deleteDialog.id);
          } else {
            await onDeleteSubject(deleteDialog.id);
          }
          setDeleteDialog(null);
        }}
      />

      <ConfirmDialog
        open={restoreConfirmOpen}
        title="Pulihkan Data dari File Backup?"
        message={`Seluruh data yang tersimpan saat ini akan diganti dengan data dari file "${pendingRestore?.fileName ?? ''}" (${pendingRestore?.state.students.length ?? 0} siswa, ${pendingRestore?.state.grades.length ?? 0} catatan nilai).`}
        confirmLabel="Ya, Timpa & Pulihkan"
        danger
        onCancel={() => setRestoreConfirmOpen(false)}
        onConfirm={async () => {
          if (!pendingRestore) return;
          setRestoring(true);
          try {
            await onRestoreDatabase(pendingRestore.state);
            setPendingRestore(null);
            setRestoreConfirmOpen(false);
          } finally {
            setRestoring(false);
          }
        }}
      />
    </div>
  );
}
