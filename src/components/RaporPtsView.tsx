import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Printer,
  Save,
  Sparkles,
} from 'lucide-react';
import type {
  Classroom,
  DatabaseState,
  PtsStudentMeta,
  SchoolConfig,
  Student,
  UserAccount,
} from '../types/curriculum.ts';
import {
  calculateStudentSubjectSummary,
  formatNipLabel,
  formatPrintDateDMY,
  type StudentSubjectSummary,
} from '../utils/calculations.ts';
import { getStudentsForClass } from '../utils/studentOrder.ts';
import { resolveTeacherForClassSubject } from '../utils/teachingAssignments.ts';

interface RaporPtsViewProps {
  db: DatabaseState;
  currentUser?: UserAccount | null;
  selectedClassId: string;
  onChangeClass: (classId: string) => void;
  onSavePtsMeta: (
    studentId: string,
    meta: PtsStudentMeta,
    options?: { silent?: boolean },
  ) => Promise<void>;
  onUpdateConfig: (
    cfg: SchoolConfig,
    options?: { silent?: boolean },
  ) => Promise<void>;
  onOpenAbsensiWali?: () => void;
}

type PtsScoreMode = 'gabungan' | 'pts_murni';

interface StudentPtsComputedRow {
  student: Student;
  perSubject: Array<{
    subjectId: string;
    kode: string;
    nama: string;
    guruPengampu: string;
    nipGuru: string;
    kktp: number;
    summary: StudentSubjectSummary;
    displayedScore: number | null;
    tuntas: boolean | null;
  }>;
  jumlahNilai: number;
  rataRata: number | null;
  jumlahDinilai: number;
  jumlahTuntas: number;
  peringkat: number | null;
}

function formatTanggalIndonesiaDefault(): string {
  return formatPrintDateDMY();
}

export function RaporPtsView({
  db,
  currentUser,
  selectedClassId,
  onChangeClass,
  onSavePtsMeta,
  onUpdateConfig,
  onOpenAbsensiWali,
}: RaporPtsViewProps) {
  const isGuru = currentUser?.role === 'guru';
  const allowedClasses = useMemo(() => {
    if (isGuru) {
      if (!currentUser?.waliClassId) return [];
      return db.classes.filter((c) => c.id === currentUser.waliClassId);
    }
    return db.classes;
  }, [currentUser, db.classes, isGuru]);

  useEffect(() => {
    if (
      isGuru &&
      allowedClasses.length > 0 &&
      !allowedClasses.some((c) => c.id === selectedClassId)
    ) {
      onChangeClass(allowedClasses[0].id);
    }
  }, [allowedClasses, isGuru, onChangeClass, selectedClassId]);

  const currentClass = allowedClasses.find((c) => c.id === selectedClassId);

  const classStudents = useMemo(
    () => getStudentsForClass(db.students, selectedClassId),
    [db.students, selectedClassId],
  );

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    classStudents[0]?.id ?? '',
  );
  const [scoreMode, setScoreMode] = useState<PtsScoreMode>('gabungan');
  const [showDeskripsi, setShowDeskripsi] = useState(true);
  const [showPeringkat, setShowPeringkat] = useState(false);

  // Local state for print settings
  const [kotaInput, setKotaInput] = useState(db.config.kota ?? '');
  const [tanggalInput, setTanggalInput] = useState(
    db.config.tanggalRaporPts ?? formatTanggalIndonesiaDefault(),
  );
  const [savingPrintCfg, setSavingPrintCfg] = useState(false);
  const [printCfgDirty, setPrintCfgDirty] = useState(false);
  const printCfgDirtyRef = useRef(false);
  const printCfgSavingRef = useRef(false);
  const printCfgVersionRef = useRef(0);
  const pendingPrintCfgRef = useRef<SchoolConfig | null>(null);
  const onUpdateConfigRef = useRef(onUpdateConfig);
  onUpdateConfigRef.current = onUpdateConfig;

  // Local state for student attendance + homeroom note
  const [sakit, setSakit] = useState(0);
  const [izin, setIzin] = useState(0);
  const [alpha, setAlpha] = useState(0);
  const [catatanWali, setCatatanWali] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaDirty, setMetaDirty] = useState(false);
  const metaDirtyRef = useRef(false);
  const metaSavingRef = useRef(false);
  const metaVersionRef = useRef(0);
  const hydratedStudentRef = useRef<string>('');
  const pendingMetaRef = useRef<{
    studentId: string;
    meta: PtsStudentMeta;
  } | null>(null);
  const onSaveMetaRef = useRef(onSavePtsMeta);
  onSaveMetaRef.current = onSavePtsMeta;

  // Print scope: single student or all students in class
  const [printScope, setPrintScope] = useState<'single' | 'all'>('single');
  const [triggerPrintAll, setTriggerPrintAll] = useState(false);

  useEffect(() => {
    if (printCfgDirtyRef.current || printCfgSavingRef.current) return;
    setKotaInput(db.config.kota ?? '');
    setTanggalInput(
      db.config.tanggalRaporPts ?? formatTanggalIndonesiaDefault(),
    );
  }, [db.config.kota, db.config.tanggalRaporPts]);

  useEffect(() => {
    if (!printCfgDirty) {
      pendingPrintCfgRef.current = null;
      return;
    }
    pendingPrintCfgRef.current = {
      ...db.config,
      kota: kotaInput.trim(),
      tanggalRaporPts: tanggalInput.trim(),
    };
  }, [db.config, kotaInput, printCfgDirty, tanggalInput]);

  useEffect(() => {
    if (!metaDirty || !selectedStudentId) {
      pendingMetaRef.current = null;
      return;
    }
    pendingMetaRef.current = {
      studentId: selectedStudentId,
      meta: {
        sakit,
        izin,
        alpha,
        catatanWali: catatanWali.trim(),
      },
    };
  }, [alpha, catatanWali, izin, metaDirty, sakit, selectedStudentId]);

  useEffect(() => {
    return () => {
      if (pendingMetaRef.current && metaDirtyRef.current) {
        void onSaveMetaRef
          .current(pendingMetaRef.current.studentId, pendingMetaRef.current.meta, {
            silent: true,
          })
          .catch(() => {});
      }
      if (pendingPrintCfgRef.current && printCfgDirtyRef.current) {
        void onUpdateConfigRef
          .current(pendingPrintCfgRef.current, { silent: true })
          .catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!classStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(classStudents[0]?.id ?? '');
    }
  }, [classStudents, selectedStudentId]);

  useEffect(() => {
    const studentChanged = hydratedStudentRef.current !== selectedStudentId;
    if (studentChanged) {
      const pending = pendingMetaRef.current;
      if (
        pending &&
        pending.studentId !== selectedStudentId &&
        metaDirtyRef.current
      ) {
        void onSaveMetaRef
          .current(pending.studentId, pending.meta, { silent: true })
          .catch(() => {});
      }
      hydratedStudentRef.current = selectedStudentId;
      metaDirtyRef.current = false;
      setMetaDirty(false);
    } else if (metaDirtyRef.current || metaSavingRef.current) {
      return;
    }

    const meta = db.ptsMeta?.[selectedStudentId];
    setSakit(meta?.sakit ?? 0);
    setIzin(meta?.izin ?? 0);
    setAlpha(meta?.alpha ?? 0);
    setCatatanWali(meta?.catatanWali ?? '');
  }, [db.ptsMeta, selectedStudentId]);

  useEffect(() => {
    if (!triggerPrintAll) return;
    const handleAfterPrint = () => {
      setPrintScope('single');
      setTriggerPrintAll(false);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    const id = window.setTimeout(() => {
      window.print();
    }, 60);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [triggerPrintAll]);

  const computedClassReports = useMemo<StudentPtsComputedRow[]>(() => {
    const gradeMap = new Map(
      db.grades
        .filter((g) => g.classId === selectedClassId)
        .map((g) => [`${g.subjectId}__${g.studentId}`, g]),
    );

    const rows: StudentPtsComputedRow[] = classStudents.map((student) => {
      let jumlahNilai = 0;
      let jumlahDinilai = 0;
      let jumlahTuntas = 0;

      const perSubject = db.subjects.map((sub) => {
        const subAssessments = db.assessments.filter(
          (a) => a.classId === selectedClassId && a.subjectId === sub.id,
        );
        const rec = gradeMap.get(`${sub.id}__${student.id}`);
        const summary = calculateStudentSubjectSummary(
          student,
          sub,
          subAssessments,
          rec,
        );

        const displayedScore =
          scoreMode === 'pts_murni'
            ? summary.avgSumatifTengah
            : summary.nilaiTengahSemester;

        const tuntas =
          displayedScore !== null
            ? Math.round(displayedScore) >= sub.kktp
            : null;

        if (displayedScore !== null) {
          jumlahNilai += displayedScore;
          jumlahDinilai += 1;
          if (tuntas) jumlahTuntas += 1;
        }

        const assignedTeacher =
          resolveTeacherForClassSubject(db, sub, selectedClassId);

        return {
          subjectId: sub.id,
          kode: sub.kode,
          nama: sub.nama,
          guruPengampu: assignedTeacher.nama,
          nipGuru: assignedTeacher.nip,
          kktp: sub.kktp,
          summary,
          displayedScore,
          tuntas,
        };
      });

      const roundedSum = Math.round(jumlahNilai * 10) / 10;
      const rataRata =
        jumlahDinilai > 0
          ? Math.round((jumlahNilai / jumlahDinilai) * 100) / 100
          : null;

      return {
        student,
        perSubject,
        jumlahNilai: roundedSum,
        rataRata,
        jumlahDinilai,
        jumlahTuntas,
        peringkat: null,
      };
    });

    const ranked = [...rows]
      .filter((r) => r.rataRata !== null)
      .sort((a, b) => {
        if ((b.rataRata ?? 0) !== (a.rataRata ?? 0)) {
          return (b.rataRata ?? 0) - (a.rataRata ?? 0);
        }
        return b.jumlahNilai - a.jumlahNilai;
      });

    const rankMap = new Map<string, number>();
    ranked.forEach((row, idx) => {
      if (idx > 0) {
        const prev = ranked[idx - 1];
        if (
          prev.rataRata === row.rataRata &&
          prev.jumlahNilai === row.jumlahNilai
        ) {
          rankMap.set(row.student.id, rankMap.get(prev.student.id) ?? idx + 1);
          return;
        }
      }
      rankMap.set(row.student.id, idx + 1);
    });

    return rows.map((row) => ({
      ...row,
      peringkat: rankMap.get(row.student.id) ?? null,
    }));
  }, [
    classStudents,
    db.assessments,
    db.grades,
    db.subjects,
    scoreMode,
    selectedClassId,
  ]);

  const currentReport =
    computedClassReports.find((r) => r.student.id === selectedStudentId) ??
    computedClassReports[0] ??
    null;

  const currentIdx = classStudents.findIndex((s) => s.id === selectedStudentId);

  const handleSavePrintConfig = async (silent = false) => {
    if (printCfgSavingRef.current) return;
    printCfgSavingRef.current = true;
    setSavingPrintCfg(true);
    const saveVersion = printCfgVersionRef.current;
    try {
      await onUpdateConfig(
        {
          ...db.config,
          kota: kotaInput.trim(),
          tanggalRaporPts: tanggalInput.trim(),
        },
        { silent },
      );
      if (printCfgVersionRef.current === saveVersion) {
        printCfgDirtyRef.current = false;
        setPrintCfgDirty(false);
        pendingPrintCfgRef.current = null;
      }
    } finally {
      printCfgSavingRef.current = false;
      setSavingPrintCfg(false);
    }
  };

  useEffect(() => {
    if (!printCfgDirty || savingPrintCfg || isGuru) return;
    const timer = window.setTimeout(() => {
      void handleSavePrintConfig(true).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printCfgDirty, savingPrintCfg, isGuru, kotaInput, tanggalInput]);

  const handleSaveStudentMeta = async (e?: React.FormEvent, silent = false) => {
    e?.preventDefault();
    if (!selectedStudentId || metaSavingRef.current) return;
    metaSavingRef.current = true;
    setSavingMeta(true);
    const saveVersion = metaVersionRef.current;
    try {
      await onSavePtsMeta(
        selectedStudentId,
        {
          sakit,
          izin,
          alpha,
          catatanWali: catatanWali.trim(),
        },
        { silent },
      );
      if (metaVersionRef.current === saveVersion) {
        metaDirtyRef.current = false;
        setMetaDirty(false);
        pendingMetaRef.current = null;
      }
    } finally {
      metaSavingRef.current = false;
      setSavingMeta(false);
    }
  };

  useEffect(() => {
    if (!metaDirty || savingMeta || !selectedStudentId) return;
    const timer = window.setTimeout(() => {
      void handleSaveStudentMeta(undefined, true).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metaDirty, savingMeta, selectedStudentId, sakit, izin, alpha, catatanWali]);

  const handleGenerateCatatan = () => {
    if (!currentReport) return;
    const firstName = currentReport.student.nama.split(' ')[0];
    const avg = currentReport.rataRata;
    const belumTuntas = currentReport.perSubject
      .filter((s) => s.tuntas === false)
      .map((s) => s.nama);

    let generated = '';
    if (avg === null) {
      generated = `Terus tingkatkan semangat belajar ${firstName} pada seluruh mata pelajaran di paruh kedua semester ini.`;
    } else if (belumTuntas.length === 0) {
      generated = `Capaian tengah semester ${firstName} sangat baik dan seluruh mata pelajaran telah melampaui KKTP. Pertahankan kedisiplinan serta keaktifan belajar hingga akhir semester.`;
    } else if (belumTuntas.length <= 2) {
      generated = `Secara umum perkembangan belajar ${firstName} sudah baik. Perlu penguatan dan pendampingan tambahan pada mata pelajaran ${belumTuntas.join(' dan ')} agar tuntas sebelum akhir semester.`;
    } else {
      generated = `${firstName} perlu meningkatkan kedisiplinan belajar, mengerjakan tugas formatif secara rutin, dan mengikuti remedial pada ${belumTuntas.slice(0, 3).join(', ')}.`;
    }
    metaVersionRef.current += 1;
    metaDirtyRef.current = true;
    setMetaDirty(true);
    setCatatanWali(generated);
  };

  if (isGuru && !currentUser?.waliClassId) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
        <p className="text-sm font-medium text-slate-900">
          Rapor Tengah Semester Khusus Wali Kelas &amp; Kurikulum
        </p>
        <p className="text-xs text-slate-500">
          Akun @{currentUser?.username} belum ditugaskan sebagai wali kelas. Hubungi Urusan Kurikulum jika Anda wali kelas untuk mengaktifkan pencetakan rapor kelas.
        </p>
      </div>
    );
  }

  if (!currentClass) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Belum ada data kelas. Tambahkan kelas melalui menu Master Data.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & Print Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div className="flex items-start gap-3">
          <div className="hidden sm:flex w-11 h-11 rounded-xl bg-gradient-to-br from-rose-600 to-pink-600 text-white shadow-xs items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Rapor Tengah Semester (PTS / STS)
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Pratinjau dan cetak laporan hasil belajar tengah semester per siswa atau sekaligus satu kelas.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!currentReport}
            onClick={() => {
              setPrintScope('single');
              setTriggerPrintAll(false);
              window.setTimeout(() => window.print(), 20);
            }}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Cetak Siswa Ini</span>
          </button>
          <button
            type="button"
            disabled={computedClassReports.length === 0}
            onClick={() => {
              setPrintScope('all');
              setTriggerPrintAll(true);
            }}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-rose-600 to-pink-600 rounded-xl hover:from-rose-700 hover:to-pink-700 shadow-xs disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Cetak Semua ({computedClassReports.length} Siswa)</span>
          </button>
        </div>
      </div>

      {/* Selector & Print Options */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs no-print">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-rose-500 via-pink-500 to-amber-400"
        />
        <div className="p-3.5 sm:p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4 items-end">
          <div>
            <label
              htmlFor="rapor-pts-class"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Pilih Kelas
            </label>
            <select
              id="rapor-pts-class"
              value={selectedClassId}
              onChange={(e) => onChangeClass(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {allowedClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  Kelas {cls.nama} — {cls.waliKelas}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rapor-pts-student"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Pilih Siswa ({classStudents.length} siswa)
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentIdx <= 0}
                onClick={() => {
                  if (currentIdx > 0) {
                    setSelectedStudentId(classStudents[currentIdx - 1].id);
                  }
                }}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center sm:p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40 shrink-0"
                title="Siswa sebelumnya"
                aria-label="Siswa sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                id="rapor-pts-student"
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {classStudents.map((stu, idx) => (
                  <option key={stu.id} value={stu.id}>
                    {stu.noAbsen ?? idx + 1}. {stu.nama} ({stu.nis || '-'})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={
                  currentIdx === -1 || currentIdx >= classStudents.length - 1
                }
                onClick={() => {
                  if (currentIdx < classStudents.length - 1) {
                    setSelectedStudentId(classStudents[currentIdx + 1].id);
                  }
                }}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center sm:p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40 shrink-0"
                title="Siswa berikutnya"
                aria-label="Siswa berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="xl:col-span-2 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500 mb-1">
                Rumus Nilai Tengah Semester
              </span>
              <div className="flex overflow-x-auto no-scrollbar sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl max-w-full">
                <button
                  type="button"
                  onClick={() => setScoreMode('gabungan')}
                  className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                    scoreMode === 'gabungan'
                      ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Gabungan (Formatif + LM + PTS)
                </button>
                <button
                  type="button"
                  onClick={() => setScoreMode('pts_murni')}
                  className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                    scoreMode === 'pts_murni'
                      ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nilai Murni PTS
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 pb-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showDeskripsi}
                  onChange={(e) => setShowDeskripsi(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>Deskripsi Capaian</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showPeringkat}
                  onChange={(e) => setShowPeringkat(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>Tampilkan Peringkat</span>
              </label>
            </div>
          </div>
        </div>

        {/* Print Place & Date Settings (Kurikulum only to save config) */}
        {!isGuru && (
          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:flex sm:flex-wrap items-end gap-3">
            <div className="sm:w-48">
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Kota / Kabupaten Cetak
              </label>
              <input
                type="text"
                value={kotaInput}
                onChange={(e) => {
                  printCfgVersionRef.current += 1;
                  printCfgDirtyRef.current = true;
                  setPrintCfgDirty(true);
                  setKotaInput(e.target.value);
                }}
                placeholder="Contoh: Surabaya"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="sm:w-56">
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Tanggal Pembagian Rapor PTS
              </label>
              <input
                type="text"
                value={tanggalInput}
                onChange={(e) => {
                  printCfgVersionRef.current += 1;
                  printCfgDirtyRef.current = true;
                  setPrintCfgDirty(true);
                  setTanggalInput(e.target.value);
                }}
                placeholder="15/10/2026"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <button
              type="button"
              disabled={savingPrintCfg || !printCfgDirty}
              onClick={() => void handleSavePrintConfig(false)}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-70 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {savingPrintCfg
                  ? 'Menyimpan...'
                  : printCfgDirty
                    ? 'Simpan Tanggal & Kota'
                    : 'Tersimpan Otomatis'}
              </span>
            </button>
          </div>
        )}
        </div>
      </div>

      {/* Attendance & Homeroom Note Editor for Selected Student */}
      {currentReport && (
        <form
          onSubmit={handleSaveStudentMeta}
          className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-2xs no-print"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Ketidakhadiran &amp; Catatan — {currentReport.student.nama}
              </h2>
              <p className="text-xs text-slate-500">
                Data ini akan tercetak di bagian bawah Rapor Tengah Semester siswa bersangkutan.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              {onOpenAbsensiWali && (
                <button
                  type="button"
                  onClick={onOpenAbsensiWali}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 whitespace-nowrap"
                >
                  <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Absen Massal</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleGenerateCatatan}
                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 border border-violet-200 rounded-xl hover:bg-violet-100 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Catatan Otomatis</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-4 grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Sakit (hr)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={365}
                  value={sakit}
                  onChange={(e) => {
                    metaVersionRef.current += 1;
                    metaDirtyRef.current = true;
                    setMetaDirty(true);
                    setSakit(Number(e.target.value));
                  }}
                  className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Izin (hr)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={365}
                  value={izin}
                  onChange={(e) => {
                    metaVersionRef.current += 1;
                    metaDirtyRef.current = true;
                    setMetaDirty(true);
                    setIzin(Number(e.target.value));
                  }}
                  className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Alpha (hr)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={365}
                  value={alpha}
                  onChange={(e) => {
                    metaVersionRef.current += 1;
                    metaDirtyRef.current = true;
                    setMetaDirty(true);
                    setAlpha(Number(e.target.value));
                  }}
                  className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="lg:col-span-6">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Catatan Wali Kelas
              </label>
              <input
                type="text"
                value={catatanWali}
                onChange={(e) => {
                  metaVersionRef.current += 1;
                  metaDirtyRef.current = true;
                  setMetaDirty(true);
                  setCatatanWali(e.target.value);
                }}
                placeholder="Tuliskan apresiasi atau arahan perkembangan belajar tengah semester..."
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="lg:col-span-2 lg:pt-5 flex justify-end">
              <button
                type="submit"
                disabled={savingMeta || !metaDirty}
                className={`w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap ${
                  metaDirty
                    ? 'text-white bg-slate-900 hover:bg-slate-800'
                    : 'text-slate-600 bg-slate-100 cursor-default'
                } disabled:opacity-70`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingMeta
                    ? 'Menyimpan...'
                    : metaDirty
                      ? 'Simpan'
                      : 'Tersimpan'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Printable Rapor Sheets */}
      {!currentReport ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Belum ada siswa pada Kelas {currentClass.nama}.
        </div>
      ) : (
        <div className="space-y-8">
          {(printScope === 'all' ? computedClassReports : [currentReport]).map(
            (report) => {
              const meta =
                report.student.id === selectedStudentId
                  ? { sakit, izin, alpha, catatanWali }
                  : (db.ptsMeta?.[report.student.id] ?? {
                      sakit: 0,
                      izin: 0,
                      alpha: 0,
                      catatanWali: '',
                    });

              return (
                <RaporPtsSheet
                  key={report.student.id}
                  report={report}
                  classroom={currentClass}
                  totalClassStudents={classStudents.length}
                  config={db.config}
                  kota={kotaInput}
                  tanggalCetak={tanggalInput}
                  scoreMode={scoreMode}
                  showDeskripsi={showDeskripsi}
                  showPeringkat={showPeringkat}
                  meta={meta}
                />
              );
            },
          )}
        </div>
      )}
    </div>
  );
}

function RaporPtsSheet({
  report,
  classroom,
  totalClassStudents,
  config,
  kota,
  tanggalCetak,
  scoreMode,
  showDeskripsi,
  showPeringkat,
  meta,
}: {
  report: StudentPtsComputedRow;
  classroom: Classroom;
  totalClassStudents: number;
  config: SchoolConfig;
  kota: string;
  tanggalCetak: string;
  scoreMode: PtsScoreMode;
  showDeskripsi: boolean;
  showPeringkat: boolean;
  meta: PtsStudentMeta;
}) {
  const formattedDate = formatPrintDateDMY(tanggalCetak);
  const placeDateText = [kota.trim(), formattedDate]
    .filter(Boolean)
    .join(', ');

  return (
    <article className="rapor-page-break bg-white border border-slate-200 rounded-xl p-4 sm:p-10 max-w-4xl mx-auto shadow-xs print:shadow-none print:border-none print:rounded-none print:p-0 print:max-w-none text-slate-900">
      {/* Official Header */}
      <header className="text-center border-b-2 border-slate-900 pb-3.5 mb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 print:text-slate-800">
          {config.namaSekolah}
          {config.npsn ? ` · NPSN ${config.npsn}` : ''}
        </p>
        <h2 className="font-display text-base sm:text-xl font-bold tracking-tight text-slate-900 mt-1">
          LAPORAN HASIL BELAJAR TENGAH SEMESTER (PTS / STS)
        </h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Kurikulum Merdeka · Tahun Ajaran {config.tahunAjaran} · Semester{' '}
          {config.semester}
        </p>
      </header>

      {/* Student Identity Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 text-xs sm:text-sm mb-5">
        <div className="space-y-1">
          <div className="grid grid-cols-[115px_10px_1fr] sm:grid-cols-[135px_12px_1fr]">
            <span className="text-slate-600">Nama Peserta Didik</span>
            <span>:</span>
            <span className="font-semibold text-slate-900">
              {report.student.nama}
            </span>
          </div>
          <div className="grid grid-cols-[115px_10px_1fr] sm:grid-cols-[135px_12px_1fr]">
            <span className="text-slate-600">NIS / NISN</span>
            <span>:</span>
            <span className="font-mono tabular-nums text-slate-800">
              {report.student.nis || '-'} / {report.student.nisn || '-'}
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="grid grid-cols-[115px_10px_1fr] sm:grid-cols-[135px_12px_1fr]">
            <span className="text-slate-600">Kelas / Fase</span>
            <span>:</span>
            <span className="font-semibold text-slate-900">
              {classroom.nama} ({classroom.fase})
            </span>
          </div>
          <div className="grid grid-cols-[115px_10px_1fr] sm:grid-cols-[135px_12px_1fr]">
            <span className="text-slate-600">Wali Kelas</span>
            <span>:</span>
            <span className="text-slate-800">{classroom.waliKelas}</span>
          </div>
        </div>
      </div>

      {/* Academic Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-slate-300 text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-800 font-semibold">
              <th className="border border-slate-300 py-2 px-2.5 w-9 text-center">
                No
              </th>
              <th className="border border-slate-300 py-2 px-3 text-left min-w-[175px]">
                Mata Pelajaran
              </th>
              <th className="border border-slate-300 py-2 px-2 text-center w-12">
                KKTP
              </th>
              <th className="border border-slate-300 py-2 px-2 text-right w-14">
                Formatif
              </th>
              <th className="border border-slate-300 py-2 px-2 text-right w-14">
                Sum. LM
              </th>
              <th className="border border-slate-300 py-2 px-2 text-right w-14">
                PTS/STS
              </th>
              <th className="border border-slate-300 py-2 px-2.5 text-right w-20 bg-slate-200/60">
                {scoreMode === 'pts_murni' ? 'Nilai PTS' : 'Nilai Akhir PTS'}
              </th>
              <th className="border border-slate-300 py-2 px-2.5 text-center w-24">
                Keterangan
              </th>
              {showDeskripsi && (
                <th className="border border-slate-300 py-2 px-3 text-left min-w-[210px]">
                  Deskripsi Capaian Kompetensi
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {report.perSubject.map((item, idx) => {
              const belowKktp = item.tuntas === false;
              return (
                <tr key={item.subjectId} className="align-top">
                  <td className="border border-slate-300 py-2 px-2.5 text-center font-mono tabular-nums text-slate-600">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 py-2 px-3">
                    <div className="font-medium text-slate-900">{item.nama}</div>
                    <div className="text-[10px] text-slate-500">
                      {item.guruPengampu}
                      {item.nipGuru ? ` · ${formatNipLabel(item.nipGuru)}` : ''}
                    </div>
                  </td>
                  <td className="border border-slate-300 py-2 px-2 text-center font-mono tabular-nums text-slate-600">
                    {item.kktp}
                  </td>
                  <td className="border border-slate-300 py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                    {item.summary.avgFormatif !== null
                      ? item.summary.avgFormatif.toFixed(1)
                      : '—'}
                  </td>
                  <td className="border border-slate-300 py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                    {item.summary.avgSumatifLM !== null
                      ? item.summary.avgSumatifLM.toFixed(1)
                      : '—'}
                  </td>
                  <td className="border border-slate-300 py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                    {item.summary.avgSumatifTengah !== null
                      ? item.summary.avgSumatifTengah.toFixed(1)
                      : '—'}
                  </td>
                  <td
                    className={`border border-slate-300 py-2 px-2.5 text-right font-mono font-semibold tabular-nums ${
                      belowKktp
                        ? 'text-amber-800 bg-amber-50/50 print:bg-transparent'
                        : 'text-slate-900 bg-slate-50/70 print:bg-transparent'
                    }`}
                  >
                    {item.displayedScore !== null
                      ? Math.round(item.displayedScore)
                      : '—'}
                  </td>
                  <td className="border border-slate-300 py-2 px-2.5 text-center">
                    {item.tuntas === null ? (
                      <span className="text-slate-400">Belum dinilai</span>
                    ) : item.tuntas ? (
                      <span className="font-medium text-teal-800 print:text-slate-900">
                        Tuntas
                      </span>
                    ) : (
                      <span className="font-medium text-amber-800 print:text-slate-900">
                        Perlu Bimbingan
                      </span>
                    )}
                  </td>
                  {showDeskripsi && (
                    <td className="border border-slate-300 py-2 px-3 text-[11px] leading-relaxed text-slate-700">
                      {item.summary.deskripsiPts || '—'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-semibold text-slate-900">
              <td
                colSpan={6}
                className="border border-slate-300 py-2 px-3 text-right"
              >
                Jumlah Nilai / Rata-Rata Tengah Semester
              </td>
              <td className="border border-slate-300 py-2 px-2.5 text-right font-mono tabular-nums">
                {report.jumlahDinilai > 0 ? report.jumlahNilai.toFixed(1) : '—'}
              </td>
              <td className="border border-slate-300 py-2 px-2.5 text-center font-mono tabular-nums">
                {report.rataRata !== null ? report.rataRata.toFixed(2) : '—'}
              </td>
              {showDeskripsi && (
                <td className="border border-slate-300 py-2 px-3 text-[11px] font-normal text-slate-600 tabular-nums">
                  Ketuntasan KKTP: {report.jumlahTuntas} dari{' '}
                  {report.perSubject.length} mata pelajaran
                  {showPeringkat && report.peringkat !== null
                    ? ` · Peringkat #${report.peringkat} dari ${totalClassStudents} siswa`
                    : ''}
                </td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      {!showDeskripsi && showPeringkat && report.peringkat !== null && (
        <p className="text-xs text-slate-700 mt-2.5 tabular-nums">
          Peringkat Kelas: <strong>#{report.peringkat}</strong> dari{' '}
          {totalClassStudents} siswa · Ketuntasan KKTP: {report.jumlahTuntas}/
          {report.perSubject.length} mapel
        </p>
      )}

      {/* Attendance & Homeroom Notes */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 mt-5 text-xs">
        <div className="sm:col-span-4">
          <table className="w-full border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100 font-semibold text-slate-800">
                <th
                  colSpan={2}
                  className="border border-slate-300 py-1.5 px-3 text-left"
                >
                  Ketidakhadiran
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-300 py-1.5 px-3">Sakit</td>
                <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                  {meta.sakit} hari
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 py-1.5 px-3">Izin</td>
                <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                  {meta.izin} hari
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 py-1.5 px-3">
                  Tanpa Keterangan
                </td>
                <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                  {meta.alpha} hari
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="sm:col-span-8 flex flex-col">
          <div className="border border-slate-300 flex-1 flex flex-col">
            <div className="bg-slate-100 border-b border-slate-300 py-1.5 px-3 font-semibold text-slate-800">
              Catatan Wali Kelas
            </div>
            <div className="p-3 text-slate-700 leading-relaxed flex-1 min-h-[68px]">
              {meta.catatanWali ||
                'Tetap semangat menjaga kedisiplinan dan capaian belajar di paruh kedua semester.'}
            </div>
          </div>
        </div>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-6 mt-8 text-xs text-slate-800">
        <div className="text-center">
          <p className="mb-14">
            Mengetahui,
            <br />
            Orang Tua / Wali
          </p>
          <p className="font-semibold border-t border-slate-400 inline-block pt-1 min-w-[140px]">
            ........................................
          </p>
        </div>

        <div className="text-center">
          <p className="mb-14">
            Mengetahui,
            <br />
            Kepala Sekolah
          </p>
          <p className="font-semibold underline">{config.kepalaSekolah}</p>
          <p className="text-[11px] font-mono text-slate-600 print:text-slate-800 mt-0.5">
            {formatNipLabel(config.nipKepalaSekolah)}
          </p>
        </div>

        <div className="text-center">
          <p className="mb-14">
            {placeDateText || '........................'}
            <br />
            Wali Kelas {classroom.nama}
          </p>
          <p className="font-semibold underline">{classroom.waliKelas}</p>
          <p className="text-[11px] font-mono text-slate-600 print:text-slate-800 mt-0.5">
            {formatNipLabel(classroom.nipWaliKelas)}
          </p>
        </div>
      </div>
    </article>
  );
}
