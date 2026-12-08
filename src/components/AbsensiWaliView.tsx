import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CalendarCheck2,
  Download,
  FileText,
  Minus,
  Plus,
  Save,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  DailyAttendanceStatus,
  DatabaseState,
  PtsStudentMeta,
  UserAccount,
} from '../types/curriculum.ts';
import { calculateStudentSubjectSummary } from '../utils/calculations.ts';
import { getStudentsForClass } from '../utils/studentOrder.ts';

interface AbsensiWaliViewProps {
  db: DatabaseState;
  currentUser?: UserAccount | null;
  selectedClassId: string;
  onChangeClass: (classId: string) => void;
  onBatchSavePtsMeta: (
    records: Array<PtsStudentMeta & { studentId: string }>,
    options?: { silent?: boolean },
  ) => Promise<void>;
  onSaveDailyAttendance: (payload: {
    classId: string;
    tanggal: string;
    records: Record<string, DailyAttendanceStatus>;
  }) => Promise<void>;
  onOpenRaporPts: () => void;
}

type DraftMap = Record<string, PtsStudentMeta>;

function buildDefaultAutoNote(
  nama: string,
  hasScores: boolean,
  belumTuntas: string[],
): string {
  const firstName = nama.split(' ')[0] || nama;
  if (!hasScores) {
    return `Terus tingkatkan semangat belajar ${firstName} pada seluruh mata pelajaran di paruh kedua semester ini.`;
  }
  if (belumTuntas.length === 0) {
    return `Capaian tengah semester ${firstName} sangat baik dan seluruh mata pelajaran telah melampaui KKTP. Pertahankan kedisiplinan serta keaktifan belajar hingga akhir semester.`;
  }
  if (belumTuntas.length <= 2) {
    return `Secara umum perkembangan belajar ${firstName} sudah baik. Perlu penguatan dan pendampingan tambahan pada mata pelajaran ${belumTuntas.join(' dan ')} agar tuntas sebelum akhir semester.`;
  }
  return `${firstName} perlu meningkatkan kedisiplinan belajar, mengerjakan tugas formatif secara rutin, dan mengikuti remedial pada ${belumTuntas.slice(0, 3).join(', ')}.`;
}

export function AbsensiWaliView({
  db,
  currentUser,
  selectedClassId,
  onChangeClass,
  onBatchSavePtsMeta,
  onSaveDailyAttendance,
  onOpenRaporPts,
}: AbsensiWaliViewProps) {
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

  const todayStr = new Date().toISOString().slice(0, 10);
  const [subMode, setSubMode] = useState<'harian' | 'rekap'>('harian');
  const [dailyDate, setDailyDate] = useState<string>(todayStr);
  const [dailyDraft, setDailyDraft] = useState<Record<string, DailyAttendanceStatus>>({});
  const [dailyDirty, setDailyDirty] = useState(false);
  const [dailySaving, setDailySaving] = useState(false);

  const [drafts, setDrafts] = useState<DraftMap>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [importNotice, setImportNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);

  const dailyPairKey = selectedClassId && dailyDate ? `${selectedClassId}__${dailyDate}` : '';
  const storedDailyEntry = dailyPairKey ? db.dailyAttendance?.[dailyPairKey] : undefined;

  useEffect(() => {
    setDailyDraft(storedDailyEntry?.records ?? {});
    setDailyDirty(false);
  }, [dailyPairKey, storedDailyEntry]);

  const dailyStats = useMemo(() => {
    let sakit = 0;
    let izin = 0;
    let alpha = 0;
    for (const stu of classStudents) {
      const st = dailyDraft[stu.id];
      if (st === 'S') sakit += 1;
      else if (st === 'I') izin += 1;
      else if (st === 'A') alpha += 1;
    }
    const hadir = Math.max(0, classStudents.length - sakit - izin - alpha);
    return { hadir, sakit, izin, alpha };
  }, [classStudents, dailyDraft]);

  const handleSetDailyStatus = (studentId: string, status: DailyAttendanceStatus | 'H') => {
    setDailyDraft((prev) => {
      const next = { ...prev };
      if (status === 'H') {
        delete next[studentId];
      } else {
        next[studentId] = status;
      }
      return next;
    });
    setDailyDirty(true);
  };

  const handleSaveDaily = async () => {
    if (!selectedClassId || !dailyDate || dailySaving) return;
    setDailySaving(true);
    try {
      await onSaveDailyAttendance({
        classId: selectedClassId,
        tanggal: dailyDate,
        records: dailyDraft,
      });
      setDailyDirty(false);
      setImportNotice({
        type: 'success',
        text: `Absensi harian tanggal ${dailyDate} tersimpan & otomatis tersambung ke Jurnal Mengajar Guru.`,
      });
    } finally {
      setDailySaving(false);
    }
  };

  const handleSyncDailyToSemester = async () => {
    if (!selectedClassId || classStudents.length === 0) return;
    const allClassDaily = Object.values(db.dailyAttendance ?? {}).filter(
      (rec) => rec.classId === selectedClassId,
    );
    if (allClassDaily.length === 0) {
      setImportNotice({
        type: 'error',
        text: 'Belum ada catatan Absensi Harian tersimpan untuk kelas ini.',
      });
      return;
    }
    const counts = new Map<string, { s: number; i: number; a: number }>();
    for (const dayRec of allClassDaily) {
      for (const [stuId, st] of Object.entries(dayRec.records ?? {})) {
        const cur = counts.get(stuId) ?? { s: 0, i: 0, a: 0 };
        if (st === 'S') cur.s += 1;
        else if (st === 'I') cur.i += 1;
        else if (st === 'A') cur.a += 1;
        counts.set(stuId, cur);
      }
    }
    const records = classStudents.map((stu) => {
      const c = counts.get(stu.id) ?? { s: 0, i: 0, a: 0 };
      const existing = drafts[stu.id] ?? db.ptsMeta?.[stu.id];
      return {
        studentId: stu.id,
        sakit: c.s,
        izin: c.i,
        alpha: c.a,
        catatanWali: (existing?.catatanWali ?? '').trim(),
      };
    });
    await onBatchSavePtsMeta(records);
    setImportNotice({
      type: 'success',
      text: `Rekap semester disinkronkan dari ${allClassDaily.length} hari absensi harian kelas ini.`,
    });
  };

  const hydratedClassRef = useRef<string>('');
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const draftVersionRef = useRef(0);
  const pendingFlushRef = useRef<{
    classId: string;
    records: Array<PtsStudentMeta & { studentId: string }>;
  } | null>(null);
  const onBatchSaveRef = useRef(onBatchSavePtsMeta);
  onBatchSaveRef.current = onBatchSavePtsMeta;

  useEffect(() => {
    if (!dirty || !selectedClassId || classStudents.length === 0) {
      pendingFlushRef.current = null;
      return;
    }
    pendingFlushRef.current = {
      classId: selectedClassId,
      records: classStudents.map((stu) => {
        const row = drafts[stu.id] ?? {
          sakit: 0,
          izin: 0,
          alpha: 0,
          catatanWali: '',
        };
        return {
          studentId: stu.id,
          sakit: row.sakit,
          izin: row.izin,
          alpha: row.alpha,
          catatanWali: row.catatanWali.trim(),
        };
      }),
    };
  }, [classStudents, dirty, drafts, selectedClassId]);

  useEffect(() => {
    return () => {
      const pending = pendingFlushRef.current;
      if (pending && dirtyRef.current && pending.records.length > 0) {
        void onBatchSaveRef.current(pending.records, { silent: true }).catch(() => {});
      }
    };
  }, []);

  // Sync draft state when class or saved ptsMeta changes (preserve active edits)
  useEffect(() => {
    const classChanged = hydratedClassRef.current !== selectedClassId;
    if (classChanged) {
      const pending = pendingFlushRef.current;
      if (
        pending &&
        pending.classId !== selectedClassId &&
        dirtyRef.current &&
        pending.records.length > 0
      ) {
        void onBatchSaveRef.current(pending.records, { silent: true }).catch(() => {});
      }
      hydratedClassRef.current = selectedClassId;
      dirtyRef.current = false;
      setDirty(false);
    } else if (dirtyRef.current || savingRef.current) {
      return;
    }

    const next: DraftMap = {};
    for (const stu of classStudents) {
      const existing = db.ptsMeta?.[stu.id];
      next[stu.id] = {
        sakit: existing?.sakit ?? 0,
        izin: existing?.izin ?? 0,
        alpha: existing?.alpha ?? 0,
        catatanWali: existing?.catatanWali ?? '',
      };
    }
    setDrafts(next);
    dirtyRef.current = false;
    setDirty(false);
  }, [classStudents, db.ptsMeta, selectedClassId]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter(
      (s) =>
        s.nama.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q),
    );
  }, [classStudents, searchQuery]);

  // Compute each student's PTS academic status for smart auto-notes
  const autoNoteByStudent = useMemo(() => {
    const gradeMap = new Map(
      db.grades
        .filter((g) => g.classId === selectedClassId)
        .map((g) => [`${g.subjectId}__${g.studentId}`, g]),
    );

    const result: Record<string, string> = {};
    for (const stu of classStudents) {
      let hasScores = false;
      const belumTuntas: string[] = [];
      for (const sub of db.subjects) {
        const subAssessments = db.assessments.filter(
          (a) => a.classId === selectedClassId && a.subjectId === sub.id,
        );
        const rec = gradeMap.get(`${sub.id}__${stu.id}`);
        const summary = calculateStudentSubjectSummary(
          stu,
          sub,
          subAssessments,
          rec,
        );
        if (summary.nilaiTengahSemester !== null) {
          hasScores = true;
          if (Math.round(summary.nilaiTengahSemester) < sub.kktp) {
            belumTuntas.push(sub.nama);
          }
        }
      }
      result[stu.id] = buildDefaultAutoNote(stu.nama, hasScores, belumTuntas);
    }
    return result;
  }, [classStudents, db.assessments, db.grades, db.subjects, selectedClassId]);

  const stats = useMemo(() => {
    let totalSakit = 0;
    let totalIzin = 0;
    let totalAlpha = 0;
    let filledNotes = 0;
    for (const stu of classStudents) {
      const item = drafts[stu.id];
      if (!item) continue;
      totalSakit += item.sakit;
      totalIzin += item.izin;
      totalAlpha += item.alpha;
      if (item.catatanWali.trim()) filledNotes += 1;
    }
    return {
      totalStudents: classStudents.length,
      totalSakit,
      totalIzin,
      totalAlpha,
      filledNotes,
    };
  }, [classStudents, drafts]);

  const updateRowField = <K extends keyof PtsStudentMeta>(
    studentId: string,
    field: K,
    value: PtsStudentMeta[K],
  ) => {
    draftVersionRef.current += 1;
    dirtyRef.current = true;
    setDrafts((prev) => {
      const current = prev[studentId] ?? {
        sakit: 0,
        izin: 0,
        alpha: 0,
        catatanWali: '',
      };
      return {
        ...prev,
        [studentId]: {
          ...current,
          [field]: value,
        },
      };
    });
    setDirty(true);
  };

  const handleNumberChange = (
    studentId: string,
    field: 'sakit' | 'izin' | 'alpha',
    raw: string,
  ) => {
    if (raw === '') {
      updateRowField(studentId, field, 0);
      return;
    }
    const parsed = Math.max(0, Math.min(365, Math.round(Number(raw)) || 0));
    updateRowField(studentId, field, parsed);
  };

  const handleKeyDownCell = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colKey: string,
  ) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const nextInput = tableRef.current?.querySelector<HTMLInputElement>(
      `input[data-row="${rowIdx + 1}"][data-col="${colKey}"]`,
    );
    if (nextInput) {
      nextInput.focus();
      nextInput.select();
    }
  };

  const handleFillEmptyAutoNotes = () => {
    let filledCount = 0;
    setDrafts((prev) => {
      const next: DraftMap = { ...prev };
      for (const stu of classStudents) {
        const cur = next[stu.id] ?? {
          sakit: 0,
          izin: 0,
          alpha: 0,
          catatanWali: '',
        };
        if (!cur.catatanWali.trim()) {
          next[stu.id] = {
            ...cur,
            catatanWali: autoNoteByStudent[stu.id] ?? '',
          };
          filledCount += 1;
        }
      }
      return next;
    });
    if (filledCount > 0) {
      draftVersionRef.current += 1;
      dirtyRef.current = true;
      setDirty(true);
      setImportNotice({
        type: 'success',
        text: `${filledCount} catatan wali kelas yang masih kosong berhasil diisi otomatis dan akan tersimpan otomatis.`,
      });
    } else {
      setImportNotice({
        type: 'success',
        text: 'Seluruh siswa di kelas ini sudah memiliki catatan wali kelas.',
      });
    }
  };

  const handleSaveAll = async (silent = false) => {
    if (classStudents.length === 0 || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const saveVersion = draftVersionRef.current;
    try {
      const records = classStudents.map((stu) => {
        const row = drafts[stu.id] ?? {
          sakit: 0,
          izin: 0,
          alpha: 0,
          catatanWali: '',
        };
        return {
          studentId: stu.id,
          sakit: row.sakit,
          izin: row.izin,
          alpha: row.alpha,
          catatanWali: row.catatanWali.trim(),
        };
      });
      await onBatchSavePtsMeta(records, { silent });
      if (draftVersionRef.current === saveVersion) {
        dirtyRef.current = false;
        setDirty(false);
        pendingFlushRef.current = null;
        if (!silent) {
          setImportNotice(null);
        }
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Debounced auto-save after 1.2s of inactivity
  useEffect(() => {
    if (!dirty || saving || classStudents.length === 0) return;
    const timer = window.setTimeout(() => {
      void handleSaveAll(true).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, saving, classStudents, drafts]);

  const handleDownloadExcel = () => {
    if (!currentClass) return;
    const rows = classStudents.map((stu, idx) => {
      const item = drafts[stu.id] ?? {
        sakit: 0,
        izin: 0,
        alpha: 0,
        catatanWali: '',
      };
      return {
        No: stu.noAbsen ?? idx + 1,
        NIS: stu.nis || '',
        NISN: stu.nisn || '',
        'Nama Siswa': stu.nama,
        Sakit: item.sakit,
        Izin: item.izin,
        Alpha: item.alpha,
        'Catatan Wali Kelas': item.catatanWali,
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 5 },
      { wch: 12 },
      { wch: 14 },
      { wch: 30 },
      { wch: 8 },
      { wch: 8 },
      { wch: 8 },
      { wch: 52 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      `Absensi ${currentClass.nama}`.slice(0, 31),
    );
    XLSX.writeFile(
      workbook,
      `Absensi_Wali_Kelas_${currentClass.nama.replace(/\s+/g, '_')}.xlsx`,
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) {
        throw new Error('Sheet Excel tidak ditemukan.');
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        firstSheet,
        { defval: '' },
      );

      if (rawRows.length === 0) {
        throw new Error('File Excel/CSV kosong.');
      }

      const getVal = (
        row: Record<string, unknown>,
        candidates: string[],
      ): unknown => {
        const entries = Object.entries(row);
        for (const cand of candidates) {
          const hit = entries.find(
            ([k]) => k.trim().toLowerCase() === cand.toLowerCase(),
          );
          if (hit !== undefined && String(hit[1]).trim() !== '') {
            return hit[1];
          }
        }
        return undefined;
      };

      const byNis = new Map<string, string>();
      const byNisn = new Map<string, string>();
      const byName = new Map<string, string>();
      for (const stu of classStudents) {
        if (stu.nis.trim()) byNis.set(stu.nis.trim().toLowerCase(), stu.id);
        if (stu.nisn.trim()) byNisn.set(stu.nisn.trim().toLowerCase(), stu.id);
        byName.set(stu.nama.trim().toLowerCase(), stu.id);
      }

      let matchedCount = 0;
      const updates: DraftMap = { ...drafts };

      for (const row of rawRows) {
        const nisRaw = String(getVal(row, ['nis', 'no induk']) ?? '').trim().toLowerCase();
        const nisnRaw = String(getVal(row, ['nisn']) ?? '').trim().toLowerCase();
        const nameRaw = String(
          getVal(row, ['nama siswa', 'nama', 'nama lengkap', 'peserta didik']) ?? '',
        )
          .trim()
          .toLowerCase();

        const studentId =
          (nisRaw && byNis.get(nisRaw)) ||
          (nisnRaw && byNisn.get(nisnRaw)) ||
          (nameRaw && byName.get(nameRaw));

        if (!studentId) continue;

        const parseDay = (val: unknown, fallback: number): number => {
          if (val === undefined || val === null || String(val).trim() === '') {
            return fallback;
          }
          const n = Math.round(Number(val));
          if (Number.isNaN(n)) return fallback;
          return Math.max(0, Math.min(365, n));
        };

        const cur = updates[studentId] ?? {
          sakit: 0,
          izin: 0,
          alpha: 0,
          catatanWali: '',
        };
        const sakitVal = getVal(row, ['sakit', 's']);
        const izinVal = getVal(row, ['izin', 'i']);
        const alphaVal = getVal(row, ['alpha', 'alpa', 'tanpa keterangan', 'a']);
        const catatanVal = getVal(row, ['catatan wali kelas', 'catatan wali', 'catatan']);

        updates[studentId] = {
          sakit: parseDay(sakitVal, cur.sakit),
          izin: parseDay(izinVal, cur.izin),
          alpha: parseDay(alphaVal, cur.alpha),
          catatanWali:
            catatanVal !== undefined
              ? String(catatanVal).trim().slice(0, 600)
              : cur.catatanWali,
        };
        matchedCount += 1;
      }

      if (matchedCount === 0) {
        throw new Error(
          'Tidak ada baris siswa yang cocok dengan daftar siswa kelas ini (cek kolom NIS / Nama Siswa).',
        );
      }

      draftVersionRef.current += 1;
      dirtyRef.current = true;
      setDrafts(updates);
      setDirty(true);
      setImportNotice({
        type: 'success',
        text: `${matchedCount} siswa berhasil dimuat dari file dan akan tersimpan otomatis.`,
      });
    } catch (err) {
      setImportNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal membaca file absensi.',
      });
    }
  };

  if (isGuru && !currentUser?.waliClassId) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
        <p className="text-sm font-medium text-slate-900">
          Halaman Khusus Wali Kelas &amp; Urusan Kurikulum
        </p>
        <p className="text-xs text-slate-500">
          Akun {currentUser?.nama || currentUser?.email || currentUser?.username} belum ditugaskan sebagai wali kelas. Hubungi Urusan Kurikulum jika Anda wali kelas dari suatu rombongan belajar.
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
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="hidden sm:flex w-11 h-11 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-xs items-center justify-center shrink-0">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Absensi &amp; Catatan Wali Kelas
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Catat absensi harian per tanggal (otomatis masuk ke Jurnal Guru) serta rekap semester &amp; catatan rapor.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={() => setSubMode('harian')}
              className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subMode === 'harian'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Absensi Harian
            </button>
            <button
              type="button"
              onClick={() => setSubMode('rekap')}
              className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subMode === 'rekap'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rekap Semester &amp; Catatan
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenRaporPts}
            className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Buka Rapor PTS</span>
          </button>
        </div>
      </div>

      {/* Controls & Summary */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-amber-500 via-orange-400 to-rose-400"
        />
        <div className="p-3.5 sm:p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 items-end">
            <div>
              <label
                htmlFor="absensi-class"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                Pilih Kelas
              </label>
              <select
                id="absensi-class"
                value={selectedClassId}
                onChange={(e) => onChangeClass(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {allowedClasses.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    Kelas {cls.nama} — {cls.waliKelas}
                  </option>
                ))}
              </select>
            </div>

            {subMode === 'harian' ? (
              <div>
                <label
                  htmlFor="absensi-daily-date"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  Tanggal Absensi Harian
                </label>
                <input
                  id="absensi-daily-date"
                  type="date"
                  value={dailyDate}
                  onChange={(e) => setDailyDate(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 tabular-nums"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="absensi-search"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  Cari Siswa
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="absensi-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Nama atau NIS..."
                    className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
            )}

            {subMode === 'harian' ? (
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-2 py-1.5">
                  <p className="text-[11px] font-medium text-emerald-700">Hadir</p>
                  <p className="font-mono text-sm font-bold text-emerald-900 tabular-nums">
                    {dailyStats.hadir}
                  </p>
                </div>
                <div className="bg-sky-50 border border-sky-200 rounded-xl px-2 py-1.5">
                  <p className="text-[11px] font-medium text-sky-700">Sakit</p>
                  <p className="font-mono text-sm font-bold text-sky-900 tabular-nums">
                    {dailyStats.sakit}
                  </p>
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-2 py-1.5">
                  <p className="text-[11px] font-medium text-amber-700">Izin</p>
                  <p className="font-mono text-sm font-bold text-amber-900 tabular-nums">
                    {dailyStats.izin}
                  </p>
                </div>
                <div className="bg-rose-50 border border-rose-200 rounded-xl px-2 py-1.5">
                  <p className="text-[11px] font-medium text-rose-700">Alpha</p>
                  <p className="font-mono text-sm font-bold text-rose-900 tabular-nums">
                    {dailyStats.alpha}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-sky-50 border border-sky-200 rounded-xl px-2 py-1.5">
                  <p className="text-[11px] font-medium text-sky-700">Sakit</p>
                  <p className="font-mono text-sm font-bold text-sky-900 tabular-nums">
                    {stats.totalSakit}
                  </p>
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-2 py-1.5">
                  <p className="text-[11px] font-medium text-amber-700">Izin</p>
                  <p className="font-mono text-sm font-bold text-amber-900 tabular-nums">
                    {stats.totalIzin}
                  </p>
                </div>
                <div className="bg-rose-50 border border-rose-200 rounded-xl px-2 py-1.5">
                  <p className="text-[11px] font-medium text-rose-700">Alpha</p>
                  <p className="font-mono text-sm font-bold text-rose-900 tabular-nums">
                    {stats.totalAlpha}
                  </p>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-2 py-1.5">
                  <p className="text-[11px] font-medium text-emerald-700">Catatan</p>
                  <p className="font-mono text-sm font-bold text-emerald-900 tabular-nums">
                    {stats.filledNotes}/{stats.totalStudents}
                  </p>
                </div>
              </div>
            )}
          </div>

          {subMode === 'harian' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama atau NIS siswa..."
                  className="w-full min-h-[40px] sm:min-h-0 pl-9 pr-3 py-1.5 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDailyDraft({});
                    setDailyDirty(true);
                  }}
                  disabled={classStudents.length === 0}
                  className="min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
                >
                  Tandai Semua Hadir
                </button>
                <button
                  type="button"
                  onClick={() => void handleSyncDailyToSemester()}
                  disabled={classStudents.length === 0}
                  className="min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-xl hover:bg-sky-100 disabled:opacity-50 whitespace-nowrap"
                >
                  Hitung ke Rekap Semester
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveDaily()}
                  disabled={dailySaving || classStudents.length === 0}
                  className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap transition-all ${
                    dailyDirty || !storedDailyEntry
                      ? 'text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 shadow-xs'
                      : 'text-emerald-700 bg-emerald-50 border border-emerald-200'
                  }`}
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span>
                    {dailySaving
                      ? 'Menyimpan...'
                      : dailyDirty
                        ? 'Simpan Absensi Harian'
                        : storedDailyEntry
                          ? 'Tersimpan di Cloud'
                          : 'Simpan Absensi Harian'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleFillEmptyAutoNotes}
                  disabled={classStudents.length === 0}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 border border-violet-200 rounded-xl hover:bg-violet-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Catatan Otomatis</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  disabled={classStudents.length === 0}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Unduh Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={classStudents.length === 0}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-xl hover:bg-sky-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>Impor Excel</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveAll(false)}
                disabled={!dirty || saving || classStudents.length === 0}
                className={`min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap transition-all ${
                  dirty
                    ? 'text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 shadow-xs'
                    : 'text-emerald-700 bg-emerald-50 border border-emerald-200 cursor-default'
                } disabled:opacity-75`}
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>
                  {saving
                    ? 'Menyimpan...'
                    : dirty
                      ? 'Simpan Rekap'
                      : 'Tersimpan Otomatis'}
                </span>
              </button>
            </div>
          )}

          {subMode === 'rekap' && dirty && (
            <div className="hidden md:flex px-3 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg items-center justify-between gap-3">
              <span>Menyimpan perubahan absensi &amp; catatan otomatis...</span>
              <button
                type="button"
                onClick={() => void handleSaveAll(false)}
                disabled={saving}
                className="px-3 py-1 text-xs font-semibold text-white bg-amber-700 rounded-md hover:bg-amber-800 whitespace-nowrap"
              >
                {saving ? 'Menyimpan...' : 'Simpan Sekarang'}
              </button>
            </div>
          )}

          {importNotice && (
            <div
              className={`px-3 py-2 text-xs rounded-lg border ${
                importNotice.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              {importNotice.text}
            </div>
          )}
        </div>
      </div>

      {subMode === 'harian' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          {classStudents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada siswa di Kelas {currentClass.nama}. Tambahkan siswa melalui menu Master Data.
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Tidak ada siswa yang sesuai dengan pencarian "{searchQuery}".
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredStudents.map((stu, idx) => {
                const st = dailyDraft[stu.id];
                return (
                  <div
                    key={stu.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums">
                        {stu.noAbsen ?? idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {stu.nama}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                          NIS {stu.nis || '-'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 sm:flex items-center gap-1.5 shrink-0">
                      {(
                        [
                          { code: 'H', label: 'Hadir', active: 'bg-emerald-600 text-white border-emerald-600' },
                          { code: 'S', label: 'Sakit', active: 'bg-sky-600 text-white border-sky-600' },
                          { code: 'I', label: 'Izin', active: 'bg-amber-500 text-white border-amber-500' },
                          { code: 'A', label: 'Alpha', active: 'bg-rose-600 text-white border-rose-600' },
                        ] as const
                      ).map((opt) => {
                        const isActive = opt.code === 'H' ? !st : st === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            onClick={() => handleSetDailyStatus(stu.id, opt.code)}
                            className={`min-h-[40px] sm:min-h-[34px] px-3 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                              isActive
                                ? opt.active
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subMode === 'rekap' && (
        <>

      {/* Mobile Card View (< md) */}
      <div className="md:hidden space-y-3">
        {classStudents.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Belum ada siswa di Kelas {currentClass.nama}. Tambahkan siswa melalui menu Master Data.
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Tidak ada siswa yang sesuai dengan pencarian "{searchQuery}".
          </div>
        ) : (
          filteredStudents.map((stu, idx) => {
            const row = drafts[stu.id] ?? {
              sakit: 0,
              izin: 0,
              alpha: 0,
              catatanWali: '',
            };
            const totalAbsent = row.sakit + row.izin + row.alpha;

            return (
              <div
                key={stu.id}
                className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-snug">
                      <span className="font-mono text-xs font-normal text-slate-400 mr-1.5 tabular-nums">
                        {stu.noAbsen ?? idx + 1}.
                      </span>
                      {stu.nama}
                    </p>
                    <p className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                      NIS {stu.nis || '-'}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${
                      totalAbsent > 0 ? 'text-amber-700' : 'text-slate-500'
                    }`}
                  >
                    Total {totalAbsent} hr
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['sakit', 'Sakit'],
                      ['izin', 'Izin'],
                      ['alpha', 'Alpha'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field} className="space-y-1">
                      <span className="block text-[11px] font-medium text-slate-600 text-center">
                        {label}
                      </span>
                      <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                        <button
                          type="button"
                          onClick={() =>
                            updateRowField(
                              stu.id,
                              field,
                              Math.max(0, row[field] - 1),
                            )
                          }
                          className="min-w-[34px] min-h-[44px] flex items-center justify-center text-slate-600 bg-slate-50 active:bg-slate-200 border-r border-slate-200 shrink-0"
                          aria-label={`Kurangi ${label} ${stu.nama}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={365}
                          value={row[field]}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            handleNumberChange(stu.id, field, e.target.value)
                          }
                          aria-label={`${label} ${stu.nama}`}
                          className="w-full min-w-0 min-h-[44px] px-1 text-center font-mono text-sm font-semibold text-slate-900 focus:outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateRowField(
                              stu.id,
                              field,
                              Math.min(365, row[field] + 1),
                            )
                          }
                          className="min-w-[34px] min-h-[44px] flex items-center justify-center text-slate-600 bg-slate-50 active:bg-slate-200 border-l border-slate-200 shrink-0"
                          aria-label={`Tambah ${label} ${stu.nama}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-medium text-slate-600">
                      Catatan Wali Kelas
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateRowField(
                          stu.id,
                          'catatanWali',
                          autoNoteByStudent[stu.id] ?? '',
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-md active:bg-teal-100"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Isi Otomatis</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={row.catatanWali}
                    onChange={(e) =>
                      updateRowField(stu.id, 'catatanWali', e.target.value)
                    }
                    placeholder="Catatan perkembangan siswa..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Floating Mobile Auto-Save Bar */}
      {dirty && (
        <div className="md:hidden fixed bottom-16 inset-x-3 z-20">
          <div className="bg-slate-900 text-white rounded-xl shadow-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs font-medium leading-snug">
              {saving
                ? 'Menyimpan otomatis ke cloud...'
                : 'Menyimpan absensi & catatan otomatis...'}
            </span>
            <button
              type="button"
              onClick={() => void handleSaveAll(false)}
              disabled={saving}
              className="min-h-[40px] px-4 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg whitespace-nowrap shrink-0"
            >
              {saving ? 'Menyimpan...' : 'Simpan Sekarang'}
            </button>
          </div>
        </div>
      )}

      {/* Batch Spreadsheet Table (Desktop >= md) */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        {classStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada siswa di Kelas {currentClass.nama}. Tambahkan siswa melalui menu Master Data.
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Tidak ada siswa yang sesuai dengan pencarian "{searchQuery}".
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              ref={tableRef}
              className="w-full text-left border-collapse text-sm"
            >
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3 w-12 text-center border-r border-slate-200">
                    No
                  </th>
                  <th className="py-2.5 px-3 w-28 border-r border-slate-200">
                    NIS
                  </th>
                  <th className="py-2.5 px-3 min-w-[200px] border-r border-slate-200">
                    Nama Siswa
                  </th>
                  <th className="py-2.5 px-2 w-24 text-center border-r border-slate-200">
                    Sakit (hr)
                  </th>
                  <th className="py-2.5 px-2 w-24 text-center border-r border-slate-200">
                    Izin (hr)
                  </th>
                  <th className="py-2.5 px-2 w-24 text-center border-r border-slate-200">
                    Alpha (hr)
                  </th>
                  <th className="py-2.5 px-2 w-20 text-center border-r border-slate-200 bg-slate-100/70">
                    Total
                  </th>
                  <th className="py-2.5 px-3 min-w-[320px]">
                    Catatan Wali Kelas
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredStudents.map((stu, idx) => {
                  const row = drafts[stu.id] ?? {
                    sakit: 0,
                    izin: 0,
                    alpha: 0,
                    catatanWali: '',
                  };
                  const totalAbsent = row.sakit + row.izin + row.alpha;

                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 text-center font-mono text-xs text-slate-500 border-r border-slate-200 tabular-nums">
                        {stu.noAbsen ?? idx + 1}
                      </td>
                      <td className="py-2 px-3 font-mono text-xs text-slate-600 border-r border-slate-200 tabular-nums">
                        {stu.nis || '-'}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900 border-r border-slate-200">
                        {stu.nama}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          data-row={idx}
                          data-col="sakit"
                          value={row.sakit}
                          onFocus={(e) => e.target.select()}
                          onKeyDown={(e) => handleKeyDownCell(e, idx, 'sakit')}
                          onChange={(e) =>
                            handleNumberChange(stu.id, 'sakit', e.target.value)
                          }
                          aria-label={`Sakit ${stu.nama}`}
                          className="w-full px-2 py-1 text-center font-mono text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          data-row={idx}
                          data-col="izin"
                          value={row.izin}
                          onFocus={(e) => e.target.select()}
                          onKeyDown={(e) => handleKeyDownCell(e, idx, 'izin')}
                          onChange={(e) =>
                            handleNumberChange(stu.id, 'izin', e.target.value)
                          }
                          aria-label={`Izin ${stu.nama}`}
                          className="w-full px-2 py-1 text-center font-mono text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          data-row={idx}
                          data-col="alpha"
                          value={row.alpha}
                          onFocus={(e) => e.target.select()}
                          onKeyDown={(e) => handleKeyDownCell(e, idx, 'alpha')}
                          onChange={(e) =>
                            handleNumberChange(stu.id, 'alpha', e.target.value)
                          }
                          aria-label={`Alpha ${stu.nama}`}
                          className="w-full px-2 py-1 text-center font-mono text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 tabular-nums"
                        />
                      </td>
                      <td
                        className={`py-2 px-2 text-center font-mono text-xs font-semibold border-r border-slate-200 tabular-nums ${
                          totalAbsent > 0
                            ? 'text-amber-800 bg-amber-50/50'
                            : 'text-slate-500 bg-slate-50/50'
                        }`}
                      >
                        {totalAbsent} hr
                      </td>
                      <td className="py-1.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            data-row={idx}
                            data-col="catatan"
                            value={row.catatanWali}
                            onKeyDown={(e) =>
                              handleKeyDownCell(e, idx, 'catatan')
                            }
                            onChange={(e) =>
                              updateRowField(
                                stu.id,
                                'catatanWali',
                                e.target.value,
                              )
                            }
                            placeholder="Catatan perkembangan siswa..."
                            className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateRowField(
                                stu.id,
                                'catatanWali',
                                autoNoteByStudent[stu.id] ?? '',
                              )
                            }
                            title="Buat catatan otomatis berdasarkan nilai PTS siswa"
                            className="p-1.5 text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 shrink-0"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="hidden md:block text-xs text-slate-500">
        Tips: Tekan tombol <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[11px]">Enter</kbd> untuk langsung turun ke siswa berikutnya pada kolom yang sama, atau gunakan tombol <strong>Unduh Excel</strong> &amp; <strong>Impor Excel</strong> untuk mengisi absensi satu kelas dari file spreadsheet wali kelas.
      </p>
        </>
      )}
    </div>
  );
}
