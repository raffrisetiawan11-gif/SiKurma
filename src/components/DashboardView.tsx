import React, { useMemo } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Minus,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ActiveTab,
  DatabaseState,
  RoleMode,
  UserAccount,
} from '../types/curriculum.ts';
import { calculateStudentSubjectSummary } from '../utils/calculations.ts';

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
    currentUser?.role !== 'guru' ||
    (currentUser.subjectIds ?? []).includes(subjectId);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {roleMode === 'kurikulum'
              ? 'Pemantauan Pengumpulan Nilai Kurikulum Merdeka'
              : 'Beranda Penilaian Guru Mata Pelajaran'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {db.config.namaSekolah} · Tahun Ajaran {db.config.tahunAjaran} · Semester {db.config.semester}
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('rekap_leger')}
            className="min-h-[44px] sm:min-h-0 px-3.5 sm:px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 text-center"
          >
            Lihat Rekap Leger
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('input_nilai')}
            className="min-h-[44px] sm:min-h-0 px-3.5 sm:px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 text-center"
          >
            Input Nilai Mapel
          </button>
        </div>
      </div>

      {/* 4-column metric strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Master Siswa Terdaftar</p>
          <p className="font-mono text-xl sm:text-2xl font-semibold text-slate-900 mt-1.5 sm:mt-2 tabular-nums">
            {stats.totalStudents}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums">
            {stats.totalClasses} rombongan belajar
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Mata Pelajaran Aktif</p>
          <p className="font-mono text-xl sm:text-2xl font-semibold text-slate-900 mt-1.5 sm:mt-2 tabular-nums">
            {stats.totalSubjects}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            Formatif &amp; Sumatif
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Setoran Terkumpul</p>
          <p className="font-mono text-xl sm:text-2xl font-semibold text-teal-700 mt-1.5 sm:mt-2 tabular-nums">
            {stats.submittedPairs} / {stats.totalPairs}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums">
            {stats.totalPairs > 0
              ? `${Math.round((stats.submittedPairs / stats.totalPairs) * 100)}% paket kelas selesai`
              : 'Belum ada paket kelas'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Rata-Rata Terinput</p>
          <p className="font-mono text-xl sm:text-2xl font-semibold text-slate-900 mt-1.5 sm:mt-2 tabular-nums">
            {stats.overallAvg !== null ? stats.overallAvg.toFixed(1) : '—'}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            Akumulasi nilai akhir
          </p>
        </div>
      </div>

      {/* Submission Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Matriks Status Penilaian Guru Mapel per Kelas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ketuk kelas pada mata pelajaran untuk langsung mengisi atau memeriksa nilai.
            </p>
          </div>
          {roleMode === 'kurikulum' && (
            <button
              type="button"
              onClick={() => onNavigateTab('katrol_nilai')}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Buka Katrol Nilai</span>
            </button>
          )}
        </div>

        {/* Mobile Subject Card List */}
        <div className="md:hidden divide-y divide-slate-200">
          {stats.matrix.map(({ subject, classCells }) => {
            const allowed = canAccessSubject(subject.id);
            return (
              <div key={subject.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium text-sm text-slate-900 truncate">
                        {subject.nama}
                      </p>
                      {currentUser?.role === 'guru' && allowed && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 shrink-0">
                          Mapel Anda
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {subject.kode} · {subject.guruPengampu}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600 tabular-nums shrink-0">
                    KKTP {subject.kktp}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {classCells.map((cell) => {
                    const statusIcon = cell.isSubmitted ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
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
                      ? 'text-teal-700'
                      : cell.filledStudents > 0
                        ? 'text-amber-700'
                        : 'text-slate-500';

                    return (
                      <button
                        key={cell.classId}
                        type="button"
                        disabled={!allowed}
                        onClick={() => {
                          if (allowed) {
                            onNavigateToGradebook(cell.classId, subject.id);
                          }
                        }}
                        className={`min-h-[44px] text-left p-2.5 rounded-lg border transition-colors ${
                          allowed
                            ? 'border-slate-200 active:bg-teal-50/50 hover:border-teal-400'
                            : 'border-slate-100 bg-slate-50/60 opacity-75 cursor-default'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-slate-900">
                            Kelas {cell.className}
                          </span>
                          {allowed && (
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
              {stats.matrix.map(({ subject, classCells }) => {
                const allowed = canAccessSubject(subject.id);
                return (
                  <tr key={subject.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-6 align-top">
                      <div className="flex items-center gap-1.5">
                        <p className="font-medium text-slate-900">{subject.nama}</p>
                        {currentUser?.role === 'guru' && allowed && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
                            Mapel Anda
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {subject.kode} · {subject.guruPengampu}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right align-top font-mono text-xs text-slate-600 tabular-nums">
                      {subject.kktp}
                    </td>
                    {classCells.map((cell) => {
                      const statusIcon = cell.isSubmitted ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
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
                        ? 'text-teal-700'
                        : cell.filledStudents > 0
                          ? 'text-amber-700'
                          : 'text-slate-500';

                      return (
                        <td key={cell.classId} className="py-3 px-4 align-top">
                          <button
                            type="button"
                            disabled={!allowed}
                            onClick={() => {
                              if (allowed) {
                                onNavigateToGradebook(cell.classId, subject.id);
                              }
                            }}
                            className={`w-full text-left p-2.5 rounded-lg border transition-colors group ${
                              allowed
                                ? 'border-slate-200 hover:border-teal-400 hover:bg-teal-50/30'
                                : 'border-slate-100 bg-slate-50/60 opacity-75 cursor-default'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusColor}`}
                              >
                                {statusIcon}
                                <span>{statusText}</span>
                              </span>
                              {allowed && (
                                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-teal-700 transition-colors" />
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
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Riwayat Katrol Nilai Terbaru
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Catatan penyesuaian nilai akhir siswa yang tetap menjaga nilai murni asli.
            </p>
          </div>
          {roleMode === 'kurikulum' && (
            <button
              type="button"
              onClick={() => onNavigateTab('katrol_nilai')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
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
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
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
                    <span className="font-semibold text-teal-700">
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
