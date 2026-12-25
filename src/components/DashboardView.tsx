import React, { useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  LayoutGrid,
  Minus,
  SlidersHorizontal,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  ActiveTab,
  DatabaseState,
  RoleMode,
  UserAccount,
} from '../types/curriculum.ts';
import { calculateStudentSubjectSummary } from '../utils/calculations.ts';
import {
  canUserAccessClassSubject,
  canUserAccessSubject,
} from '../utils/teachingAssignments.ts';

const SUBJECT_TILE_PALETTES = [
  'bg-teal-100 text-teal-800 border-teal-200',
  'bg-sky-100 text-sky-800 border-sky-200',
  'bg-indigo-100 text-indigo-800 border-indigo-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-rose-100 text-rose-800 border-rose-200',
  'bg-emerald-100 text-emerald-800 border-emerald-200',
  'bg-violet-100 text-violet-800 border-violet-200',
];

interface DashboardViewProps {
  db: DatabaseState;
  roleMode: RoleMode;
  currentUser?: UserAccount | null;
  onNavigateToGradebook: (classId: string, subjectId: string) => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

export function DashboardView({
  db,
  roleMode,
  currentUser,
  onNavigateToGradebook,
  onNavigateTab,
}: DashboardViewProps) {
  const stats = useMemo(() => {
    const totalPairs = db.classes.length * db.subjects.length;
    let submittedPairs = 0;
    let totalScoreSum = 0;
    let totalScoreCount = 0;

    const gradeMap = new Map(db.grades.map((g) => [g.id, g]));

    const matrix = db.subjects.map((subject) => {
      const classCells = db.classes.map((cls) => {
        const classStudents = db.students.filter((s) => s.classId === cls.id);
        const classAssessments = db.assessments.filter(
          (a) => a.classId === cls.id && a.subjectId === subject.id,
        );
        const isSubmitted = subject.submittedClassIds.includes(cls.id);
        if (isSubmitted) submittedPairs += 1;

        let filledStudents = 0;
        let sumNilai = 0;
        let tuntasCount = 0;

        for (const stu of classStudents) {
          const rec = gradeMap.get(`${cls.id}__${subject.id}__${stu.id}`);
          const summary = calculateStudentSubjectSummary(
            stu,
            subject,
            classAssessments,
            rec,
          );
          if (summary.nilaiAkhir !== null) {
            filledStudents += 1;
            sumNilai += summary.nilaiAkhir;
            totalScoreSum += summary.nilaiAkhir;
            totalScoreCount += 1;
            if (summary.tuntasKKTP) {
              tuntasCount += 1;
            }
          }
        }

        const avg =
          filledStudents > 0
            ? Math.round((sumNilai / filledStudents) * 10) / 10
            : null;

        return {
          classId: cls.id,
          className: cls.nama,
          totalStudents: classStudents.length,
          filledStudents,
          assessmentCount: classAssessments.length,
          isSubmitted,
          avg,
          tuntasCount,
        };
      });

      return {
        subject,
        classCells,
      };
    });

    const overallAvg =
      totalScoreCount > 0
        ? Math.round((totalScoreSum / totalScoreCount) * 10) / 10
        : null;

    return {
      totalStudents: db.students.length,
      totalClasses: db.classes.length,
      totalSubjects: db.subjects.length,
      submittedPairs,
      totalPairs,
      overallAvg,
      matrix,
    };
  }, [db]);

  const classMap = new Map(db.classes.map((c) => [c.id, c.nama]));
  const subjectMap = new Map(db.subjects.map((s) => [s.id, s.nama]));
  const canAccessSubject = (subjectId: string) =>
    canUserAccessSubject(currentUser, subjectId);
  const canAccessCell = (classId: string, subjectId: string) =>
    canUserAccessClassSubject(currentUser, classId, subjectId);

  const completionPct =
    stats.totalPairs > 0
      ? Math.round((stats.submittedPairs / stats.totalPairs) * 100)
      : 0;

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Branded Hero Welcome Banner with SiKurma Mascot */}
      <div className="relative overflow-hidden rounded-3xl brand-hero-surface text-white p-5 sm:p-7 shadow-[0_14px_34px_-16px_rgba(13,115,125,0.45)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-[#39B5A8]/25 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-28 -bottom-16 w-48 h-48 rounded-full bg-[#F29F3D]/20 blur-2xl"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="min-w-0 max-w-2xl">
            <p className="text-xs font-semibold text-[#CBEFEC] tracking-wide mb-1">
              SiKurma · Administrasi Digital
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
              {roleMode === 'kurikulum'
                ? 'Pemantauan Pengumpulan Nilai Kurikulum Merdeka'
                : 'Beranda Penilaian Guru Mata Pelajaran'}
            </h1>
            <p className="text-xs sm:text-sm text-[#DDF3F2] mt-1.5 tabular-nums">
              {db.config.namaSekolah} · TA {db.config.tahunAjaran} · Semester {db.config.semester}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap lg:flex-nowrap sm:items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('jurnal_guru')}
              className="min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-white/14 hover:bg-white/24 border border-white/25 rounded-xl transition-colors whitespace-nowrap shrink-0 text-center"
            >
              Jurnal Mengajar
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('sk_dokumen')}
              className="min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-white/14 hover:bg-white/24 border border-white/25 rounded-xl transition-colors whitespace-nowrap shrink-0 text-center"
            >
              SK &amp; Surat
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('rekap_leger')}
              className="min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-white/14 hover:bg-white/24 border border-white/25 rounded-xl transition-colors whitespace-nowrap shrink-0 text-center"
            >
              Rekap Leger
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('input_nilai')}
              className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs sm:text-sm font-semibold text-[#0A4D56] bg-white hover:bg-[#FFF8E7] rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0 text-center"
            >
              Input Nilai Mapel
            </button>
          </div>
        </div>
      </div>

      {/* 4-column metric strip aligned to SiKurma logo palette */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
          <div aria-hidden="true" className="h-1 w-full bg-[#2A74B8]" />
          <div className="p-3.5 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">Master Siswa Terdaftar</p>
              <span className="w-8 h-8 rounded-lg bg-[#2A74B8]/10 text-[#2A74B8] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </span>
            </div>
            <p className="font-mono text-xl sm:text-2xl font-bold text-[#142D45] mt-1.5 tabular-nums">
              {stats.totalStudents}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums">
              {stats.totalClasses} rombongan belajar
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
          <div aria-hidden="true" className="h-1 w-full bg-[#0D737D]" />
          <div className="p-3.5 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">Mata Pelajaran Aktif</p>
              <span className="w-8 h-8 rounded-lg bg-[#0D737D]/10 text-[#0D737D] flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </span>
            </div>
            <p className="font-mono text-xl sm:text-2xl font-bold text-[#142D45] mt-1.5 tabular-nums">
              {stats.totalSubjects}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
              Formatif &amp; Sumatif
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
          <div aria-hidden="true" className="h-1 w-full bg-[#39B5A8]" />
          <div className="p-3.5 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">Setoran Terkumpul</p>
              <span className="w-8 h-8 rounded-lg bg-[#39B5A8]/15 text-[#0D737D] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <p className="font-mono text-xl sm:text-2xl font-bold text-[#0D737D] mt-1.5 tabular-nums">
              {stats.submittedPairs} / {stats.totalPairs}
            </p>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0D737D] to-[#39B5A8]"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums">
              {stats.totalPairs > 0
                ? `${completionPct}% paket kelas selesai`
                : 'Belum ada paket kelas'}
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
          <div aria-hidden="true" className="h-1 w-full bg-[#F29F3D]" />
          <div className="p-3.5 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">Rata-Rata Terinput</p>
              <span className="w-8 h-8 rounded-lg bg-[#F29F3D]/15 text-[#B4690E] flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </span>
            </div>
            <p className="font-mono text-xl sm:text-2xl font-bold text-[#142D45] mt-1.5 tabular-nums">
              {stats.overallAvg !== null ? stats.overallAvg.toFixed(1) : '—'}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
              Akumulasi nilai akhir
            </p>
          </div>
        </div>
      </div>

      {/* Submission Matrix */}
      <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-slate-50/90 to-sky-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-3">
            <span className="hidden sm:flex w-9 h-9 rounded-xl bg-sky-100 text-sky-700 items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Matriks Status Penilaian Guru Mapel per Kelas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ketuk kelas pada mata pelajaran untuk langsung mengisi atau memeriksa nilai.
              </p>
            </div>
          </div>
          {roleMode === 'kurikulum' && (
            <button
              type="button"
              onClick={() => onNavigateTab('katrol_nilai')}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-xs font-medium text-violet-700 border border-violet-200 whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Buka Katrol Nilai</span>
            </button>
          )}
        </div>

        {/* Mobile Subject Card List */}
        <div className="md:hidden divide-y divide-slate-200">
          {stats.matrix.map(({ subject, classCells }, subIdx) => {
            const allowed = canAccessSubject(subject.id);
            const tilePalette =
              SUBJECT_TILE_PALETTES[subIdx % SUBJECT_TILE_PALETTES.length];
            return (
              <div key={subject.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`px-2 py-1 rounded-lg border font-mono text-[11px] font-bold shrink-0 ${tilePalette}`}
                    >
                      {subject.kode}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-900 truncate">
                        {subject.nama}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {subject.guruPengampu}
                        {currentUser?.role === 'guru' && allowed
                          ? ' · Mapel Anda'
                          : ''}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md tabular-nums shrink-0">
                    KKTP {subject.kktp}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {classCells.map((cell) => {
                    const cellAllowed = canAccessCell(cell.classId, subject.id);
                    const statusIcon = cell.isSubmitted ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : cell.filledStudents > 0 ? (
                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    ) : (
                      <Minus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    );

                    const statusText = cell.isSubmitted
                      ? 'Terkumpul'
                      : cell.filledStudents > 0
                        ? `Draf (${cell.filledStudents}/${cell.totalStudents})`
                        : 'Belum diisi';

                    const statusColor = cell.isSubmitted
                      ? 'text-emerald-700'
                      : cell.filledStudents > 0
                        ? 'text-amber-700'
                        : 'text-slate-500';

                    const cellSurface = !cellAllowed
                      ? 'border-slate-100 bg-slate-50/60 opacity-65 cursor-default'
                      : cell.isSubmitted
                        ? 'border-emerald-200 bg-emerald-50/60 active:bg-emerald-100/60'
                        : cell.filledStudents > 0
                          ? 'border-amber-200 bg-amber-50/60 active:bg-amber-100/60'
                          : 'border-slate-200 bg-white hover:border-sky-300 active:bg-sky-50/50';

                    return (
                      <button
                        key={cell.classId}
                        type="button"
                        disabled={!cellAllowed}
                        onClick={() => {
                          if (cellAllowed) {
                            onNavigateToGradebook(cell.classId, subject.id);
                          }
                        }}
                        className={`min-h-[44px] text-left p-2.5 rounded-xl border transition-colors ${cellSurface}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-slate-900">
                            Kelas {cell.className}
                          </span>
                          {cellAllowed && (
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                        </div>
                        <div className={`mt-1 flex items-center gap-1 text-[11px] font-medium ${statusColor}`}>
                          {statusIcon}
                          <span className="truncate">{statusText}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                          Rata:{' '}
                          <strong className="font-mono text-slate-800">
                            {cell.avg !== null ? cell.avg.toFixed(1) : '—'}
                          </strong>{' '}
                          · Tuntas {cell.tuntasCount}/{cell.totalStudents}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Matrix Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-3 px-6 min-w-[220px]">Mata Pelajaran & Guru</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">KKTP</th>
                {db.classes.map((cls) => (
                  <th key={cls.id} className="py-3 px-4 min-w-[175px]">
                    Kelas {cls.nama}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {stats.matrix.map(({ subject, classCells }, subIdx) => {
                const allowed = canAccessSubject(subject.id);
                const tilePalette =
                  SUBJECT_TILE_PALETTES[subIdx % SUBJECT_TILE_PALETTES.length];
                return (
                  <tr key={subject.id} className="hover:bg-sky-50/30 transition-colors">
                    <td className="py-3.5 px-6 align-top">
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 px-2 py-1 rounded-lg border font-mono text-[11px] font-bold shrink-0 ${tilePalette}`}
                        >
                          {subject.kode}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{subject.nama}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {subject.guruPengampu}
                            {currentUser?.role === 'guru' && allowed
                              ? ' · Mapel Anda'
                              : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right align-top font-mono text-xs font-semibold text-amber-800 tabular-nums">
                      {subject.kktp}
                    </td>
                    {classCells.map((cell) => {
                      const cellAllowed = canAccessCell(cell.classId, subject.id);
                      const statusIcon = cell.isSubmitted ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : cell.filledStudents > 0 ? (
                        <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <Minus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      );

                      const statusText = cell.isSubmitted
                        ? 'Terkumpul'
                        : cell.filledStudents > 0
                          ? `Draf (${cell.filledStudents}/${cell.totalStudents})`
                          : 'Belum diisi';

                      const statusColor = cell.isSubmitted
                        ? 'text-emerald-700'
                        : cell.filledStudents > 0
                          ? 'text-amber-700'
                          : 'text-slate-500';

                      const cellSurface = !cellAllowed
                        ? 'border-slate-100 bg-slate-50/60 opacity-65 cursor-default'
                        : cell.isSubmitted
                          ? 'border-emerald-200 bg-emerald-50/55 hover:border-emerald-400 hover:bg-emerald-50'
                          : cell.filledStudents > 0
                            ? 'border-amber-200 bg-amber-50/55 hover:border-amber-400 hover:bg-amber-50'
                            : 'border-slate-200 bg-white hover:border-sky-400 hover:bg-sky-50/40';

                      return (
                        <td key={cell.classId} className="py-3 px-4 align-top">
                          <button
                            type="button"
                            disabled={!cellAllowed}
                            onClick={() => {
                              if (cellAllowed) {
                                onNavigateToGradebook(cell.classId, subject.id);
                              }
                            }}
                            className={`w-full text-left p-2.5 rounded-xl border transition-colors group ${cellSurface}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusColor}`}
                              >
                                {statusIcon}
                                <span>{statusText}</span>
                              </span>
                              {cellAllowed && (
                                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-sky-600 transition-colors" />
                              )}
                            </div>
                            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                              <span>
                                Rata:{' '}
                                <strong className="font-mono text-slate-800">
                                  {cell.avg !== null ? cell.avg.toFixed(1) : '—'}
                                </strong>
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Tuntas {cell.tuntasCount}/{cell.totalStudents}
                              </span>
                            </div>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Katrol Logs */}
      <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-slate-50/90 to-violet-50/40 flex items-center justify-between gap-2">
          <div className="flex items-start gap-3">
            <span className="hidden sm:flex w-9 h-9 rounded-xl bg-violet-100 text-violet-700 items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Riwayat Katrol Nilai Terbaru
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Catatan penyesuaian nilai akhir siswa yang tetap menjaga nilai murni asli.
              </p>
            </div>
          </div>
          {roleMode === 'kurikulum' && (
            <button
              type="button"
              onClick={() => onNavigateTab('katrol_nilai')}
              className="px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-xs font-medium text-violet-700 whitespace-nowrap shrink-0 transition-colors"
            >
              Kelola Katrol
            </button>
          )}
        </div>

        {db.katrolLogs.length === 0 ? (
          <div className="px-6 py-8 text-center">
            <p className="text-sm text-slate-600">
              Belum ada penyesuaian katrol nilai yang diterapkan.
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Gunakan menu Katrol Nilai jika terdapat nilai siswa di bawah KKTP yang perlu penyesuaian proporsional.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {db.katrolLogs.slice(0, 6).map((log) => {
              const methodLabel =
                log.metode === 'linear'
                  ? 'Skala Linear Min-Max'
                  : log.metode === 'offset'
                    ? `Tambah Poin (+${log.params.offsetPoints})`
                    : 'Angkat Batas KKTP';

              return (
                <div
                  key={log.id}
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm hover:bg-violet-50/20 transition-colors"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {subjectMap.get(log.subjectId) ?? 'Mapel'} · Kelas{' '}
                      {classMap.get(log.classId) ?? '-'}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {methodLabel} · {log.affectedCount} siswa disesuaikan · Oleh{' '}
                      {log.appliedBy}
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 font-mono tabular-nums shrink-0">
                    Rata-rata {log.avgBefore.toFixed(1)} →{' '}
                    <span className="font-semibold text-emerald-700">
                      {log.avgAfter.toFixed(1)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
