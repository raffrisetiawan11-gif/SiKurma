import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  DatabaseState,
  KatrolMethod,
  KatrolParams,
  UserAccount,
} from '../types/curriculum.ts';
import {
  calculateStudentSubjectSummary,
  computeKatrolPreview,
  exportToCSV,
  type StudentSubjectSummary,
} from '../utils/calculations.ts';
import { getStudentsForClass } from '../utils/studentOrder.ts';
import {
  canUserAccessClassSubject,
  getAllowedSubjectsForUser,
} from '../utils/teachingAssignments.ts';
import { ConfirmDialog } from './UiPrimitives.tsx';

interface KatrolViewProps {
  db: DatabaseState;
  currentUser?: UserAccount | null;
  selectedClassId: string;
  selectedSubjectId: string;
  onChangeClass: (classId: string) => void;
  onChangeSubject: (subjectId: string) => void;
  onApplyKatrol: (payload: {
    classId: string;
    subjectId: string;
    metode: KatrolMethod;
    params: KatrolParams;
    updates: Array<{ studentId: string; katrolScore: number | null }>;
    avgBefore: number;
    avgAfter: number;
  }) => Promise<void>;
  onResetKatrol: (classId: string, subjectId: string) => Promise<void>;
}

export function KatrolView({
  db,
  currentUser,
  selectedClassId,
  selectedSubjectId,
  onChangeClass,
  onChangeSubject,
  onApplyKatrol,
  onResetKatrol,
}: KatrolViewProps) {
  const allowedSubjects = useMemo(() => {
    if (!currentUser || currentUser.role === 'kurikulum') return db.subjects;
    return getAllowedSubjectsForUser(currentUser, db.subjects);
  }, [currentUser, db.subjects]);

  const effectiveSubjectId = useMemo(() => {
    if (allowedSubjects.some((s) => s.id === selectedSubjectId)) {
      return selectedSubjectId;
    }
    return allowedSubjects[0]?.id ?? '';
  }, [allowedSubjects, selectedSubjectId]);

  const allowedClasses = useMemo(() => {
    if (!currentUser || currentUser.role === 'kurikulum') return db.classes;
    if (!effectiveSubjectId) return [];
    return db.classes.filter((cls) =>
      canUserAccessClassSubject(currentUser, cls.id, effectiveSubjectId),
    );
  }, [currentUser, db.classes, effectiveSubjectId]);

  const effectiveClassId = useMemo(() => {
    if (allowedClasses.some((c) => c.id === selectedClassId)) {
      return selectedClassId;
    }
    return allowedClasses[0]?.id ?? '';
  }, [allowedClasses, selectedClassId]);

  useEffect(() => {
    if (effectiveSubjectId && effectiveSubjectId !== selectedSubjectId) {
      onChangeSubject(effectiveSubjectId);
    }
  }, [effectiveSubjectId, selectedSubjectId, onChangeSubject]);

  useEffect(() => {
    if (effectiveClassId && effectiveClassId !== selectedClassId) {
      onChangeClass(effectiveClassId);
    }
  }, [effectiveClassId, selectedClassId, onChangeClass]);

  const currentClass = allowedClasses.find((c) => c.id === effectiveClassId);
  const currentSubject = allowedSubjects.find((s) => s.id === effectiveSubjectId);

  const [metode, setMetode] = useState<KatrolMethod>('linear');
  const [minTarget, setMinTarget] = useState<number>(
    currentSubject?.kktp ?? 75,
  );
  const [maxTarget, setMaxTarget] = useState<number>(95);
  const [offsetPoints, setOffsetPoints] = useState<number>(6);
  const [maxCap, setMaxCap] = useState<number>(98);
  const [applying, setApplying] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const classStudents = useMemo(
    () => getStudentsForClass(db.students, selectedClassId),
    [db.students, selectedClassId],
  );

  const classAssessments = useMemo(
    () =>
      db.assessments.filter(
        (a) =>
          a.classId === selectedClassId && a.subjectId === selectedSubjectId,
      ),
    [db.assessments, selectedClassId, selectedSubjectId],
  );

  const summariesMap = useMemo(() => {
    const map = new Map<string, StudentSubjectSummary>();
    if (!currentSubject) return map;
    for (const stu of classStudents) {
      const rec = db.grades.find(
        (g) =>
          g.classId === selectedClassId &&
          g.subjectId === selectedSubjectId &&
          g.studentId === stu.id,
      );
      map.set(
        stu.id,
        calculateStudentSubjectSummary(
          stu,
          currentSubject,
          classAssessments,
          rec,
        ),
      );
    }
    return map;
  }, [
    classStudents,
    classAssessments,
    currentSubject,
    db.grades,
    selectedClassId,
    selectedSubjectId,
  ]);

  const params: KatrolParams = {
    minTarget,
    maxTarget,
    offsetPoints,
    maxCap,
  };

  const previewRows = useMemo(() => {
    if (!currentSubject) return [];
    return computeKatrolPreview(
      classStudents,
      summariesMap,
      currentSubject.kktp,
      metode,
      params,
    );
  }, [classStudents, summariesMap, currentSubject, metode, minTarget, maxTarget, offsetPoints, maxCap]);

  const activeSavedKatrol = useMemo(() => {
    return classStudents.some((stu) => {
      const rec = db.grades.find(
        (g) =>
          g.classId === selectedClassId &&
          g.subjectId === selectedSubjectId &&
          g.studentId === stu.id,
      );
      return rec?.katrolScore !== null && rec?.katrolScore !== undefined;
    });
  }, [classStudents, db.grades, selectedClassId, selectedSubjectId]);

  const metrics = useMemo(() => {
    const validBefore = previewRows
      .map((r) => r.nilaiMurni)
      .filter((v): v is number => v !== null);
    const validAfter = previewRows
      .map((r) => r.nilaiKatrol)
      .filter((v): v is number => v !== null);

    const avgBefore =
      validBefore.length > 0
        ? Math.round(
            (validBefore.reduce((a, b) => a + b, 0) / validBefore.length) * 10,
          ) / 10
        : 0;
    const avgAfter =
      validAfter.length > 0
        ? Math.round(
            (validAfter.reduce((a, b) => a + b, 0) / validAfter.length) * 10,
          ) / 10
        : 0;

    const minBefore = validBefore.length > 0 ? Math.min(...validBefore) : null;
    const minAfter = validAfter.length > 0 ? Math.min(...validAfter) : null;
    const maxBefore = validBefore.length > 0 ? Math.max(...validBefore) : null;
    const maxAfter = validAfter.length > 0 ? Math.max(...validAfter) : null;

    const tuntasBefore = previewRows.filter((r) => r.tuntasSebelum).length;
    const tuntasAfter = previewRows.filter((r) => r.tuntasSesudah).length;

    return {
      count: validBefore.length,
      avgBefore,
      avgAfter,
      minBefore,
      minAfter,
      maxBefore,
      maxAfter,
      tuntasBefore,
      tuntasAfter,
    };
  }, [previewRows]);

  const handleApply = async () => {
    if (!currentSubject || metrics.count === 0) return;
    setApplying(true);
    try {
      await onApplyKatrol({
        classId: effectiveClassId,
        subjectId: effectiveSubjectId,
        metode,
        params,
        updates: previewRows.map((r) => ({
          studentId: r.student.id,
          katrolScore: r.nilaiKatrol,
        })),
        avgBefore: metrics.avgBefore,
        avgAfter: metrics.avgAfter,
      });
    } finally {
      setApplying(false);
    }
  };

  const handleExportKatrol = () => {
    if (!currentClass || !currentSubject) return;
    const headers = [
      'No',
      'NIS',
      'Nama Siswa',
      'Nilai Murni',
      'Nilai Hasil Katrol',
      'Selisih (+)',
      'Status KKTP Sebelum',
      'Status KKTP Sesudah',
    ];
    const rows = previewRows.map((r, idx) => [
      r.student.noAbsen ?? idx + 1,
      r.student.nis,
      r.student.nama,
      r.nilaiMurni ?? '',
      r.nilaiKatrol ?? '',
      r.delta !== null ? (r.delta >= 0 ? `+${r.delta}` : r.delta) : '',
      r.tuntasSebelum === null
        ? '-'
        : r.tuntasSebelum
          ? 'Tuntas'
          : 'Belum Tuntas',
      r.tuntasSesudah === null
        ? '-'
        : r.tuntasSesudah
          ? 'Tuntas'
          : 'Belum Tuntas',
    ]);
    exportToCSV(
      `Katrol_Nilai_${currentSubject.kode}_${currentClass.nama}.csv`,
      headers,
      rows,
    );
  };

  if (!currentClass || !currentSubject) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Pilih atau tambahkan kelas dan mata pelajaran di Master Data terlebih dahulu.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="hidden sm:flex w-11 h-11 rounded-xl bg-gradient-to-br from-violet-600 to-purple-600 text-white shadow-xs items-center justify-center shrink-0">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Katrol Nilai Siswa
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Sesuaikan nilai akhir secara proporsional dengan tetap menyimpan nilai murni asli guru secara aman.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportKatrol}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Ekspor Pratinjau CSV</span>
          </button>

          {activeSavedKatrol && (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Reset ke Nilai Murni</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleApply}
            disabled={applying || metrics.count === 0}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-violet-600 to-purple-600 rounded-xl hover:from-violet-700 hover:to-purple-700 shadow-xs disabled:bg-none disabled:bg-slate-200 disabled:text-slate-400 transition-all whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>
              {applying ? 'Menerapkan...' : 'Terapkan Katrol ke Leger'}
            </span>
          </button>
        </div>
      </div>

      {/* Class & Subject + Method Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Left Config Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
          <div
            aria-hidden="true"
            className="h-1 w-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500"
          />
          <div className="p-4 sm:p-5 space-y-5">
          <div className="space-y-3">
            <div>
              <label
                htmlFor="katrol-class"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Kelas
              </label>
              <select
                id="katrol-class"
                value={effectiveClassId}
                onChange={(e) => onChangeClass(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {allowedClasses.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    Kelas {cls.nama}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="katrol-subject"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Mata Pelajaran
              </label>
              <select
                id="katrol-subject"
                value={effectiveSubjectId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  onChangeSubject(nextId);
                  const nextSub = allowedSubjects.find((s) => s.id === nextId);
                  if (nextSub) setMinTarget(nextSub.kktp);
                }}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {allowedSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.nama} (KKTP {sub.kktp})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <p className="text-xs font-semibold text-slate-700 mb-2.5">
              Pilih Metode Katrol Nilai
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setMetode('linear')}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  metode === 'linear'
                    ? 'border-violet-500 bg-violet-50/70'
                    : 'border-slate-200 hover:border-violet-200'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">
                  1. Skala Linear (Min–Max Target)
                </p>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Memetakan rentang nilai asli terendah–tertinggi ke rentang target baru secara proporsional.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMetode('offset')}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  metode === 'offset'
                    ? 'border-violet-500 bg-violet-50/70'
                    : 'border-slate-200 hover:border-violet-200'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">
                  2. Tambah Poin Tetap (+Offset)
                </p>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Menambahkan poin bonus merata ke seluruh siswa dengan batas atas maksimum.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMetode('kktp_floor')}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  metode === 'kktp_floor'
                    ? 'border-violet-500 bg-violet-50/70'
                    : 'border-slate-200 hover:border-violet-200'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">
                  3. Angkat Batas KKTP
                </p>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Siswa di bawah KKTP ({currentSubject.kktp}) diangkat minimal mencapai KKTP secara proporsional; nilai tuntas tetap.
                </p>
              </button>
            </div>
          </div>

          {/* Method Parameters */}
          <div className="border-t border-slate-200 pt-4 space-y-4">
            {metode === 'linear' && (
              <>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="min-target"
                      className="font-medium text-slate-700"
                    >
                      Target Nilai Terendah Baru
                    </label>
                    <span className="font-mono font-semibold text-teal-700 tabular-nums">
                      {minTarget}
                    </span>
                  </div>
                  <input
                    id="min-target"
                    type="range"
                    min={50}
                    max={95}
                    value={minTarget}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setMinTarget(val);
                      if (val > maxTarget) setMaxTarget(val);
                    }}
                    className="w-full accent-teal-700"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="max-target"
                      className="font-medium text-slate-700"
                    >
                      Target Nilai Tertinggi Baru
                    </label>
                    <span className="font-mono font-semibold text-teal-700 tabular-nums">
                      {maxTarget}
                    </span>
                  </div>
                  <input
                    id="max-target"
                    type="range"
                    min={minTarget}
                    max={100}
                    value={maxTarget}
                    onChange={(e) => setMaxTarget(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
              </>
            )}

            {metode === 'offset' && (
              <>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="offset-points"
                      className="font-medium text-slate-700"
                    >
                      Tambahan Poin
                    </label>
                    <span className="font-mono font-semibold text-teal-700 tabular-nums">
                      +{offsetPoints}
                    </span>
                  </div>
                  <input
                    id="offset-points"
                    type="range"
                    min={1}
                    max={25}
                    value={offsetPoints}
                    onChange={(e) => setOffsetPoints(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="max-cap"
                      className="font-medium text-slate-700"
                    >
                      Batas Maksimal Nilai
                    </label>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {maxCap}
                    </span>
                  </div>
                  <input
                    id="max-cap"
                    type="range"
                    min={75}
                    max={100}
                    value={maxCap}
                    onChange={(e) => setMaxCap(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
              </>
            )}

            {metode === 'kktp_floor' && (
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                KKTP aktif untuk <strong>{currentSubject.nama}</strong> adalah{' '}
                <strong className="font-mono text-slate-900">
                  {currentSubject.kktp}
                </strong>
                . Seluruh nilai murni di bawah {currentSubject.kktp} akan
                diangkat ke rentang{' '}
                <strong className="font-mono">
                  {currentSubject.kktp}–{Math.min(100, currentSubject.kktp + 3)}
                </strong>{' '}
                menjaga urutan peringkat kelas.
              </div>
            )}
          </div>
          </div>
        </div>

        {/* Right Live Preview Table */}
        <div className="lg:col-span-8 space-y-4">
          {/* Before/After 4-metric bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
              <div aria-hidden="true" className="h-1 w-full bg-sky-500" />
              <div className="p-3.5 sm:p-4">
                <p className="text-xs text-slate-500">Rata-Rata Kelas</p>
                <p className="font-mono text-base font-bold text-slate-900 mt-1 tabular-nums">
                  {metrics.avgBefore.toFixed(1)} →{' '}
                  <span className="text-sky-700">
                    {metrics.avgAfter.toFixed(1)}
                  </span>
                </p>
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
              <div aria-hidden="true" className="h-1 w-full bg-emerald-500" />
              <div className="p-3.5 sm:p-4">
                <p className="text-xs text-slate-500">Tuntas KKTP ({currentSubject.kktp})</p>
                <p className="font-mono text-base font-bold text-slate-900 mt-1 tabular-nums">
                  {metrics.tuntasBefore} →{' '}
                  <span className="text-emerald-700">
                    {metrics.tuntasAfter}/{metrics.count}
                  </span>
                </p>
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
              <div aria-hidden="true" className="h-1 w-full bg-amber-500" />
              <div className="p-3.5 sm:p-4">
                <p className="text-xs text-slate-500">Nilai Terendah</p>
                <p className="font-mono text-base font-bold text-slate-900 mt-1 tabular-nums">
                  {metrics.minBefore !== null ? metrics.minBefore.toFixed(1) : '—'} →{' '}
                  <span className="text-amber-700">
                    {metrics.minAfter !== null ? metrics.minAfter.toFixed(1) : '—'}
                  </span>
                </p>
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
              <div aria-hidden="true" className="h-1 w-full bg-violet-500" />
              <div className="p-3.5 sm:p-4">
                <p className="text-xs text-slate-500">Nilai Tertinggi</p>
                <p className="font-mono text-base font-bold text-slate-900 mt-1 tabular-nums">
                  {metrics.maxBefore !== null ? metrics.maxBefore.toFixed(1) : '—'} →{' '}
                  <span className="text-violet-700">
                    {metrics.maxAfter !== null ? metrics.maxAfter.toFixed(1) : '—'}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* Preview Comparison Table */}
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-violet-50/40 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800">
                Pratinjau Perbandingan Nilai Murni vs Katrol · Kelas{' '}
                {currentClass.nama}
              </span>
              {activeSavedKatrol ? (
                <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Katrol aktif tersimpan</span>
                </span>
              ) : (
                <span className="text-slate-400">
                  Belum ada katrol diterapkan
                </span>
              )}
            </div>

            {metrics.count === 0 ? (
              <div className="p-8 sm:p-10 text-center text-sm text-slate-500">
                Belum ada nilai murni yang diisi oleh guru mapel untuk Kelas{' '}
                {currentClass.nama} pada mata pelajaran {currentSubject.nama}.
              </div>
            ) : (
              <>
                {/* Mobile Comparison List */}
                <div className="md:hidden divide-y divide-slate-200">
                  {previewRows.map((row, idx) => {
                    if (row.nilaiMurni === null) {
                      return (
                        <div key={row.student.id} className="px-4 py-3 flex items-center justify-between text-xs text-slate-400">
                          <span>
                            {row.student.noAbsen ?? idx + 1}. {row.student.nama}
                          </span>
                          <span>Belum dinilai</span>
                        </div>
                      );
                    }

                    const statusText =
                      !row.tuntasSebelum && row.tuntasSesudah
                        ? 'Terangkat Tuntas'
                        : row.tuntasSesudah
                          ? 'Tuntas'
                          : 'Di bawah KKTP';

                    const statusColor =
                      !row.tuntasSebelum && row.tuntasSesudah
                        ? 'text-teal-700 font-medium'
                        : row.tuntasSesudah
                          ? 'text-slate-600'
                          : 'text-amber-700';

                    return (
                      <div key={row.student.id} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            <span className="font-mono text-xs text-slate-400 mr-1.5 tabular-nums">
                              {row.student.noAbsen ?? idx + 1}.
                            </span>
                            {row.student.nama}
                          </p>
                          <p className={`text-[11px] mt-0.5 ${statusColor}`}>
                            {statusText}
                          </p>
                        </div>

                        <div className="text-right font-mono tabular-nums shrink-0">
                          <p className="text-sm font-semibold text-slate-900">
                            <span className="text-slate-500 font-normal">
                              {row.nilaiMurni.toFixed(1)}
                            </span>{' '}
                            →{' '}
                            <span className="text-teal-800">
                              {row.nilaiKatrol !== null ? row.nilaiKatrol.toFixed(1) : '—'}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {row.delta !== null
                              ? row.delta > 0
                                ? `+${row.delta.toFixed(1)}`
                                : row.delta.toFixed(1)
                              : '—'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4 w-10 text-center">No</th>
                      <th className="py-2.5 px-4">Nama Siswa</th>
                      <th className="py-2.5 px-4 text-right">Nilai Murni</th>
                      <th className="py-2.5 px-4 text-right text-teal-800">
                        Pratinjau Katrol
                      </th>
                      <th className="py-2.5 px-4 text-right">Selisih</th>
                      <th className="py-2.5 px-4">Perubahan Status KKTP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {previewRows.map((row, idx) => {
                      if (row.nilaiMurni === null) {
                        return (
                          <tr key={row.student.id} className="text-slate-400">
                            <td className="py-2.5 px-4 text-center font-mono text-xs tabular-nums">
                              {row.student.noAbsen ?? idx + 1}
                            </td>
                            <td className="py-2.5 px-4">{row.student.nama}</td>
                            <td className="py-2.5 px-4 text-right font-mono">—</td>
                            <td className="py-2.5 px-4 text-right font-mono">—</td>
                            <td className="py-2.5 px-4 text-right font-mono">—</td>
                            <td className="py-2.5 px-4 text-xs">Belum dinilai</td>
                          </tr>
                        );
                      }

                      const statusText =
                        !row.tuntasSebelum && row.tuntasSesudah
                          ? 'Terangkat menjadi Tuntas'
                          : row.tuntasSesudah
                            ? 'Tuntas'
                            : 'Masih di bawah KKTP';

                      const statusColor =
                        !row.tuntasSebelum && row.tuntasSesudah
                          ? 'text-teal-700 font-medium'
                          : row.tuntasSesudah
                            ? 'text-slate-600'
                            : 'text-amber-700';

                      return (
                        <tr
                          key={row.student.id}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-2.5 px-4 text-center font-mono text-xs text-slate-500 tabular-nums">
                            {row.student.noAbsen ?? idx + 1}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {row.student.nama}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                              row.tuntasSebelum
                                ? 'text-slate-700'
                                : 'text-amber-700 font-medium'
                            }`}
                          >
                            {row.nilaiMurni.toFixed(1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono font-semibold text-teal-800 tabular-nums">
                            {row.nilaiKatrol !== null
                              ? row.nilaiKatrol.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {row.delta !== null
                              ? row.delta > 0
                                ? `+${row.delta.toFixed(1)}`
                                : row.delta.toFixed(1)
                              : '—'}
                          </td>
                          <td className={`py-2.5 px-4 text-xs ${statusColor}`}>
                            {statusText}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset ke Nilai Murni"
        message={`Katrol nilai untuk ${currentSubject.nama} Kelas ${currentClass.nama} akan dihapus sehingga nilai kembali menggunakan nilai murni guru. Lanjutkan?`}
        confirmLabel="Ya, Reset Nilai"
        danger
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={async () => {
          await onResetKatrol(effectiveClassId, effectiveSubjectId);
          setConfirmResetOpen(false);
        }}
      />
    </div>
  );
}
