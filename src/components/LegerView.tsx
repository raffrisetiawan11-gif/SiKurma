import React, { useMemo, useState } from 'react';
import { Download, FileDown, FileSpreadsheet, Printer, Search } from 'lucide-react';
import type { DatabaseState } from '../types/curriculum.ts';
import {
  calculateClassLeger,
  exportToCSV,
  formatNipLabel,
  formatPrintDateDMY,
} from '../utils/calculations.ts';
import { exportLegerXLSX } from '../utils/gradeExcel.ts';
import { exportLegerPDF } from '../utils/legerPrintPdf.ts';
import { getStudentsForClass } from '../utils/studentOrder.ts';
import { KopSuratHeader } from './KopSuratHeader.tsx';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';

interface LegerViewProps {
  db: DatabaseState;
  selectedClassId: string;
  onChangeClass: (classId: string) => void;
}

type SortMode = 'absen' | 'rata_desc' | 'nama_asc';
type LegerScoreMode = 'akhir' | 'murni' | 'pts';

export function LegerView({
  db,
  selectedClassId,
  onChangeClass,
}: LegerViewProps) {
  const [scoreMode, setScoreMode] = useState<LegerScoreMode>('akhir');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('absen');
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  const currentClass = db.classes.find((c) => c.id === selectedClassId);

  const classStudents = useMemo(
    () => getStudentsForClass(db.students, selectedClassId),
    [db.students, selectedClassId],
  );

  const legerRows = useMemo(
    () =>
      calculateClassLeger(
        classStudents,
        db.subjects,
        db.assessments,
        db.grades,
        selectedClassId,
        scoreMode,
      ),
    [classStudents, db.subjects, db.assessments, db.grades, selectedClassId, scoreMode],
  );

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? legerRows.filter(
          (r) =>
            r.student.nama.toLowerCase().includes(q) ||
            r.student.nis.toLowerCase().includes(q),
        )
      : legerRows;

    if (sortMode === 'rata_desc') {
      return [...filtered].sort(
        (a, b) => (b.rataRata ?? -1) - (a.rataRata ?? -1),
      );
    }
    if (sortMode === 'nama_asc') {
      return [...filtered].sort((a, b) =>
        a.student.nama.localeCompare(b.student.nama, 'id'),
      );
    }
    return filtered;
  }, [legerRows, searchQuery, sortMode]);

  const classAggregates = useMemo(() => {
    const perSubject: Record<
      string,
      { sum: number; count: number; avg: number | null; tuntas: number }
    > = {};

    for (const sub of db.subjects) {
      let sum = 0;
      let count = 0;
      let tuntas = 0;
      for (const row of legerRows) {
        const sc = row.subjectScores[sub.id];
        if (sc && sc.nilaiDitampilkan !== null) {
          sum += sc.nilaiDitampilkan;
          count += 1;
          if (sc.tuntas) tuntas += 1;
        }
      }
      perSubject[sub.id] = {
        sum: Math.round(sum * 10) / 10,
        count,
        avg: count > 0 ? Math.round((sum / count) * 100) / 100 : null,
        tuntas,
      };
    }

    const validAvgs = legerRows
      .map((r) => r.rataRata)
      .filter((v): v is number => v !== null);
    const overallAvg =
      validAvgs.length > 0
        ? Math.round(
            (validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length) * 100,
          ) / 100
        : null;
    const overallSum =
      Math.round(
        legerRows.reduce((acc, r) => acc + r.jumlahNilai, 0) * 10,
      ) / 10;

    return { perSubject, overallAvg, overallSum };
  }, [db.subjects, legerRows]);

  const hasAnyKatrol = useMemo(
    () =>
      legerRows.some((row) =>
        db.subjects.some((s) => row.subjectScores[s.id]?.katrolScore !== null),
      ),
    [legerRows, db.subjects],
  );

  const handleExportLegerCSV = () => {
    if (!currentClass) return;
    const headers = [
      'No',
      'NIS',
      'NISN',
      'Nama Siswa',
      'L/P',
      ...db.subjects.map((s) => `${s.nama} (${s.kode})`),
      'Jumlah Nilai',
      'Rata-Rata',
      'Mapel Tuntas',
      'Peringkat',
    ];

    const rows = filteredAndSortedRows.map((row, idx) => [
      sortMode === 'absen' ? (row.student.noAbsen ?? idx + 1) : idx + 1,
      row.student.nis,
      row.student.nisn,
      row.student.nama,
      row.student.jenisKelamin,
      ...db.subjects.map(
        (s) => row.subjectScores[s.id]?.nilaiDitampilkan ?? '',
      ),
      row.jumlahMapelDinilai > 0 ? row.jumlahNilai : '',
      row.rataRata ?? '',
      `${row.jumlahTuntas}/${db.subjects.length}`,
      row.peringkat ?? '',
    ]);

    const suffix =
      scoreMode === 'pts'
        ? 'Tengah_Semester_PTS'
        : scoreMode === 'akhir'
          ? 'Setelah_Katrol'
          : 'Murni';

    exportToCSV(
      `Leger_Nilai_Kelas_${currentClass.nama}_${suffix}.csv`,
      headers,
      rows,
    );
  };

  const handleExportLegerExcel = () => {
    if (!currentClass) return;
    const scoreModeLabel =
      scoreMode === 'pts'
        ? 'Tengah Semester (PTS/STS)'
        : scoreMode === 'akhir'
          ? 'Nilai Akhir (Setelah Katrol)'
          : 'Nilai Murni';
    const fileSuffix =
      scoreMode === 'pts'
        ? 'Tengah_Semester_PTS'
        : scoreMode === 'akhir'
          ? 'Setelah_Katrol'
          : 'Murni';

    exportLegerXLSX({
      config: db.config,
      classroom: currentClass,
      subjects: db.subjects,
      scoreModeLabel,
      fileSuffix,
      rows: filteredAndSortedRows.map((row, idx) => ({
        no: sortMode === 'absen' ? (row.student.noAbsen ?? idx + 1) : idx + 1,
        nis: row.student.nis || '',
        nisn: row.student.nisn || '',
        nama: row.student.nama,
        jenisKelamin: row.student.jenisKelamin,
        subjectValues: db.subjects.map(
          (s) => row.subjectScores[s.id]?.nilaiDitampilkan ?? '',
        ),
        jumlahNilai: row.jumlahMapelDinilai > 0 ? row.jumlahNilai : '',
        rataRata: row.rataRata ?? '',
        tuntasText: `${row.jumlahTuntas}/${db.subjects.length}`,
        peringkat: row.peringkat ?? '',
      })),
    });
  };

  if (!currentClass) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Belum ada data kelas. Tambahkan kelas di menu Master Data.
      </div>
    );
  }

  const handleExportLegerPDF = () => {
    exportLegerPDF({
      config: db.config,
      classroom: currentClass,
      subjects: db.subjects,
      rows: filteredAndSortedRows,
      scoreMode,
      sortMode,
    });
  };

  const handlePrintLeger = () => {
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
        handleExportLegerPDF();
      }
    }, 350);
  };

  return (
    <div className="space-y-6">
      {/* Print-only Official School Header */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <h2 className="text-lg font-bold text-slate-900">
          {scoreMode === 'pts'
            ? 'LEGER REKAPITULASI NILAI TENGAH SEMESTER (PTS / STS)'
            : 'LEGER REKAPITULASI NILAI KURIKULUM MERDEKA'}
        </h2>
        <p className="text-xs text-slate-700 mt-1">
          {db.config.namaSekolah} · Tahun Ajaran {db.config.tahunAjaran} ·
          Semester {db.config.semester} · Kelas {currentClass.nama} · Wali
          Kelas: {currentClass.waliKelas}
        </p>
      </div>

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div className="flex items-start gap-3">
          <div className="hidden sm:flex w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-xs items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Rekapitulasi &amp; Leger Nilai Kelas
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Akumulasi jumlah nilai, rata-rata per siswa, dan ketuntasan KKTP lintas seluruh mata pelajaran.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPrintPreviewOpen(true)}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Pratinjau &amp; Cetak</span>
          </button>
          <button
            type="button"
            onClick={handleExportLegerPDF}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span>Unduh PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportLegerExcel}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-600 rounded-xl hover:from-emerald-700 hover:to-teal-700 shadow-xs transition-all whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handleExportLegerCSV}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs no-print">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-indigo-500 via-blue-500 to-cyan-500"
        />
        <div className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-3">
          <div>
            <label
              htmlFor="leger-class"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Kelas
            </label>
            <select
              id="leger-class"
              value={selectedClassId}
              onChange={(e) => onChangeClass(e.target.value)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {db.classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  Kelas {cls.nama} — {cls.waliKelas}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="leger-sort"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Urutan
            </label>
            <select
              id="leger-sort"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="absen">Urutan Daftar Siswa</option>
              <option value="rata_desc">Peringkat Rata-Rata Tertinggi</option>
              <option value="nama_asc">Nama Siswa (A–Z)</option>
            </select>
          </div>

          <div className="sm:min-w-[210px]">
            <label
              htmlFor="leger-search"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Cari Siswa
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="leger-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nama atau NIS..."
                className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:items-end gap-1.5">
          <span className="text-xs font-medium text-slate-500">
            Sumber Skor Ditampilkan
          </span>
          <div className="flex overflow-x-auto no-scrollbar sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl max-w-full">
            <button
              type="button"
              onClick={() => setScoreMode('akhir')}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                scoreMode === 'akhir'
                  ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Nilai Akhir (Katrol)
            </button>
            <button
              type="button"
              onClick={() => setScoreMode('murni')}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                scoreMode === 'murni'
                  ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Nilai Murni
            </button>
            <button
              type="button"
              onClick={() => setScoreMode('pts')}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                scoreMode === 'pts'
                  ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              PTS / STS
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* Mobile Leger Cards (< md, hidden when printing) */}
      <div className="md:hidden space-y-3 print:hidden">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <div>
            Kelas <strong className="text-slate-900">{currentClass.nama}</strong> ·{' '}
            <span className="tabular-nums">{classStudents.length} Siswa</span>
          </div>
          {classAggregates.overallAvg !== null && (
            <div className="tabular-nums">
              Rata Kelas:{' '}
              <strong className="font-mono text-teal-800">
                {classAggregates.overallAvg.toFixed(2)}
              </strong>
            </div>
          )}
        </div>

        {filteredAndSortedRows.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Tidak ada data siswa yang cocok.
          </div>
        ) : (
          filteredAndSortedRows.map((row, idx) => (
            <div
              key={row.student.id}
              className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                    <span className="font-mono text-xs font-normal text-slate-400 mr-1.5 tabular-nums">
                      {sortMode === 'absen' ? (row.student.noAbsen ?? idx + 1) : idx + 1}.
                    </span>
                    {row.student.nama}
                  </p>
                  <p className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                    NIS {row.student.nis || '-'} · {row.student.jenisKelamin} · Tuntas{' '}
                    {row.jumlahTuntas}/{db.subjects.length}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="font-mono text-base font-bold text-teal-800 tabular-nums">
                    {row.rataRata !== null ? row.rataRata.toFixed(2) : '—'}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {row.peringkat !== null ? `Rank #${row.peringkat}` : 'Belum ada rank'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {db.subjects.map((sub) => {
                  const cell = row.subjectScores[sub.id];
                  const val = cell?.nilaiDitampilkan ?? null;
                  const isKatrolled =
                    scoreMode === 'akhir' &&
                    cell?.katrolScore !== null &&
                    cell?.katrolScore !== cell?.nilaiMurni;
                  const belowKktp = cell?.tuntas === false;

                  return (
                    <div
                      key={sub.id}
                      className={`px-2 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-1 ${
                        belowKktp
                          ? 'border-amber-200 bg-amber-50/50 text-amber-800'
                          : isKatrolled
                            ? 'border-teal-200 bg-teal-50/40 text-teal-800'
                            : 'border-slate-200 bg-slate-50/50 text-slate-700'
                      }`}
                    >
                      <span className="font-medium truncate">{sub.kode}</span>
                      <span className="font-mono font-semibold tabular-nums shrink-0">
                        {val !== null ? `${val.toFixed(0)}${isKatrolled ? '*' : ''}` : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Leger Table (Desktop + Print) */}
      <div className="hidden md:block print:block bg-white border border-slate-200/90 rounded-2xl print:rounded-none overflow-hidden shadow-2xs print:shadow-none print-unclip">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-indigo-50/40 print:bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div>
            Kelas <strong className="text-slate-900">{currentClass.nama}</strong> · Wali Kelas{' '}
            <strong className="text-slate-900">{currentClass.waliKelas}</strong> ·{' '}
            <span className="tabular-nums">{classStudents.length} Siswa</span>
          </div>
          {scoreMode === 'akhir' && hasAnyKatrol && (
            <div className="text-indigo-700 print:text-slate-700 font-medium">
              * Angka bertanda bintang menandakan nilai telah disesuaikan dengan Katrol Nilai
            </div>
          )}
        </div>

        <div className="overflow-x-auto gradebook-scroll">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-indigo-50/70 print:bg-slate-100 border-b border-slate-200 text-xs font-semibold text-indigo-950 print:text-slate-900">
                <th className="py-3 px-3 w-10 text-center sticky left-0 z-20 bg-slate-50 border-r border-slate-200">
                  No
                </th>
                <th className="py-3 px-3 w-24 sticky left-10 z-20 bg-slate-50 border-r border-slate-200">
                  NIS
                </th>
                <th className="py-3 px-4 min-w-[210px] sticky left-[136px] z-20 bg-slate-50 border-r border-slate-200">
                  Nama Siswa
                </th>
                <th className="py-3 px-2.5 text-center border-r border-slate-200">
                  L/P
                </th>
                {db.subjects.map((sub) => (
                  <th
                    key={sub.id}
                    className="py-3 px-3 text-right min-w-[84px] border-r border-slate-200"
                    title={`${sub.nama} · KKTP ${sub.kktp}`}
                  >
                    <div className="font-semibold text-slate-800">{sub.kode}</div>
                    <div className="text-[11px] font-normal text-slate-400 tabular-nums">
                      KKTP {sub.kktp}
                    </div>
                  </th>
                ))}
                <th className="py-3 px-3.5 text-right bg-slate-100/80 border-r border-slate-200 whitespace-nowrap">
                  Jumlah Nilai
                </th>
                <th className="py-3 px-3.5 text-right bg-slate-100/80 border-r border-slate-200 whitespace-nowrap">
                  Rata-Rata
                </th>
                <th className="py-3 px-3 text-center border-r border-slate-200 whitespace-nowrap">
                  Tuntas
                </th>
                <th className="py-3 px-3 text-center whitespace-nowrap">
                  Peringkat
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredAndSortedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8 + db.subjects.length}
                    className="py-10 text-center text-slate-500"
                  >
                    Tidak ada data siswa yang cocok.
                  </td>
                </tr>
              ) : (
                filteredAndSortedRows.map((row, idx) => (
                  <tr
                    key={row.student.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-2.5 px-3 text-center font-mono text-xs text-slate-500 sticky left-0 z-10 bg-white border-r border-slate-200 tabular-nums">
                      {sortMode === 'absen' ? (row.student.noAbsen ?? idx + 1) : idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-500 sticky left-10 z-10 bg-white border-r border-slate-200 tabular-nums">
                      {row.student.nis || '-'}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 sticky left-[136px] z-10 bg-white border-r border-slate-200 whitespace-nowrap">
                      {row.student.nama}
                    </td>
                    <td className="py-2.5 px-2.5 text-center text-xs text-slate-500 border-r border-slate-200">
                      {row.student.jenisKelamin}
                    </td>

                    {db.subjects.map((sub) => {
                      const cell = row.subjectScores[sub.id];
                      const val = cell?.nilaiDitampilkan ?? null;
                      const isKatrolled =
                        scoreMode === 'akhir' &&
                        cell?.katrolScore !== null &&
                        cell?.katrolScore !== cell?.nilaiMurni;
                      const belowKktp = cell?.tuntas === false;

                      return (
                        <td
                          key={sub.id}
                          className={`py-2.5 px-3 text-right font-mono text-sm border-r border-slate-200 tabular-nums ${
                            belowKktp
                              ? 'text-amber-700 bg-amber-50/40 font-medium'
                              : isKatrolled
                                ? 'text-teal-700 font-medium'
                                : 'text-slate-800'
                          }`}
                          title={
                            isKatrolled
                              ? `Nilai Murni: ${cell?.nilaiMurni ?? '-'} → Katrol: ${cell?.katrolScore ?? '-'}`
                              : undefined
                          }
                        >
                          {val !== null ? (
                            <span>
                              {val.toFixed(1)}
                              {isKatrolled ? '*' : ''}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}

                    <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-900 bg-slate-50/70 border-r border-slate-200 tabular-nums">
                      {row.jumlahMapelDinilai > 0
                        ? row.jumlahNilai.toFixed(1)
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-teal-800 bg-slate-50/70 border-r border-slate-200 tabular-nums">
                      {row.rataRata !== null ? row.rataRata.toFixed(2) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-xs text-slate-600 border-r border-slate-200 tabular-nums">
                      {row.jumlahTuntas}/{db.subjects.length}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-xs font-semibold text-slate-800 tabular-nums">
                      {row.peringkat !== null ? `#${row.peringkat}` : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {legerRows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-200 text-xs font-semibold text-slate-800">
                  <td
                    colSpan={4}
                    className="py-3 px-4 text-right sticky left-0 z-10 bg-slate-100 border-r border-slate-200"
                  >
                    Rata-Rata Kelas
                  </td>
                  {db.subjects.map((sub) => {
                    const agg = classAggregates.perSubject[sub.id];
                    return (
                      <td
                        key={sub.id}
                        className="py-3 px-3 text-right font-mono border-r border-slate-200 tabular-nums"
                      >
                        {agg?.avg !== null && agg?.avg !== undefined
                          ? agg.avg.toFixed(1)
                          : '—'}
                      </td>
                    );
                  })}
                  <td className="py-3 px-3.5 text-right font-mono border-r border-slate-200 tabular-nums">
                    {classAggregates.overallSum.toFixed(1)}
                  </td>
                  <td className="py-3 px-3.5 text-right font-mono text-teal-800 border-r border-slate-200 tabular-nums">
                    {classAggregates.overallAvg !== null
                      ? classAggregates.overallAvg.toFixed(2)
                      : '—'}
                  </td>
                  <td colSpan={2} className="py-3 px-3 text-center text-slate-500">
                    Total {legerRows.length} siswa
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Print Footer Signature */}
      <div className="hidden print:grid grid-cols-3 gap-8 pt-10 text-xs text-slate-800">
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
          <p>Mengetahui,</p>
          <p>Waka Urusan Kurikulum</p>
          <div className="h-16" />
          <p className="font-semibold underline">{db.config.wakaKurikulum}</p>
          <p className="text-[11px] font-mono mt-0.5">
            {formatNipLabel(db.config.nipWakaKurikulum)}
          </p>
        </div>
        <div>
          <p>
            {db.config.kota ? `${db.config.kota}, ` : ''}
            {formatPrintDateDMY()}
          </p>
          <p>Wali Kelas {currentClass.nama}</p>
          <div className="h-16" />
          <p className="font-semibold underline">{currentClass.waliKelas}</p>
          <p className="text-[11px] font-mono mt-0.5">
            {formatNipLabel(currentClass.nipWaliKelas)}
          </p>
        </div>
      </div>

      {/* Print Preview Modal */}
      <PrintPreviewModal
        open={printPreviewOpen}
        onClose={() => setPrintPreviewOpen(false)}
        title={`Pratinjau Cetak — Leger Kelas ${currentClass.nama}`}
        subtitle={`${filteredAndSortedRows.length} siswa · ${
          scoreMode === 'pts'
            ? 'Mode PTS / STS'
            : scoreMode === 'akhir'
              ? 'Nilai Akhir (Katrol)'
              : 'Nilai Murni'
        }`}
        paperOrientation="landscape"
        onPrintNow={handlePrintLeger}
        onDownloadPdf={handleExportLegerPDF}
      >
        <div className="bg-white text-black">
          <KopSuratHeader config={db.config} compact />
          <div className="pb-2 mb-3 text-center">
            <h2 className="text-sm sm:text-base font-bold uppercase">
              {scoreMode === 'pts'
                ? 'LEGER REKAPITULASI NILAI TENGAH SEMESTER (PTS / STS)'
                : 'LEGER REKAPITULASI NILAI KURIKULUM MERDEKA'}
            </h2>
            <p className="text-xs mt-1 text-slate-700">
              Tahun Ajaran {db.config.tahunAjaran} · Semester {db.config.semester} · Kelas{' '}
              {currentClass.nama} · Wali Kelas: {currentClass.waliKelas}
              {currentClass.nipWaliKelas
                ? ` (${formatNipLabel(currentClass.nipWaliKelas)})`
                : ''}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-black text-[11px]">
              <thead>
                <tr className="bg-gray-100 font-semibold">
                  <th className="border border-black p-1 text-center w-8">No</th>
                  <th className="border border-black p-1 text-center w-16">NIS</th>
                  <th className="border border-black p-1 text-left">Nama Siswa</th>
                  <th className="border border-black p-1 text-center w-8">L/P</th>
                  {db.subjects.map((sub) => (
                    <th
                      key={sub.id}
                      className="border border-black p-1 text-center"
                    >
                      {sub.kode || sub.nama.slice(0, 6)}
                    </th>
                  ))}
                  <th className="border border-black p-1 text-right">Jml</th>
                  <th className="border border-black p-1 text-right">Rata2</th>
                  <th className="border border-black p-1 text-center">Tuntas</th>
                  <th className="border border-black p-1 text-center">Rank</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedRows.map((row, idx) => (
                  <tr key={row.student.id}>
                    <td className="border border-black p-1 text-center font-mono tabular-nums">
                      {sortMode === 'absen'
                        ? (row.student.noAbsen ?? idx + 1)
                        : idx + 1}
                    </td>
                    <td className="border border-black p-1 text-center font-mono tabular-nums">
                      {row.student.nis || '-'}
                    </td>
                    <td className="border border-black p-1 font-medium">
                      {row.student.nama}
                    </td>
                    <td className="border border-black p-1 text-center">
                      {row.student.jenisKelamin}
                    </td>
                    {db.subjects.map((sub) => {
                      const val =
                        row.subjectScores[sub.id]?.nilaiDitampilkan ?? null;
                      return (
                        <td
                          key={sub.id}
                          className="border border-black p-1 text-right font-mono tabular-nums"
                        >
                          {val !== null ? val.toFixed(1) : '—'}
                        </td>
                      );
                    })}
                    <td className="border border-black p-1 text-right font-mono font-semibold tabular-nums">
                      {row.jumlahMapelDinilai > 0
                        ? row.jumlahNilai.toFixed(1)
                        : '—'}
                    </td>
                    <td className="border border-black p-1 text-right font-mono font-semibold tabular-nums">
                      {row.rataRata !== null ? row.rataRata.toFixed(2) : '—'}
                    </td>
                    <td className="border border-black p-1 text-center font-mono tabular-nums">
                      {row.jumlahTuntas}/{db.subjects.length}
                    </td>
                    <td className="border border-black p-1 text-center font-mono tabular-nums">
                      {row.peringkat !== null ? `#${row.peringkat}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              {legerRows.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-100 font-semibold">
                    <td colSpan={4} className="border border-black p-1 text-right">
                      Rata-Rata Kelas
                    </td>
                    {db.subjects.map((sub) => {
                      const agg = classAggregates.perSubject[sub.id];
                      return (
                        <td
                          key={sub.id}
                          className="border border-black p-1 text-right font-mono tabular-nums"
                        >
                          {agg?.avg !== null && agg?.avg !== undefined
                            ? agg.avg.toFixed(1)
                            : '—'}
                        </td>
                      );
                    })}
                    <td className="border border-black p-1 text-right font-mono tabular-nums">
                      {classAggregates.overallSum.toFixed(1)}
                    </td>
                    <td className="border border-black p-1 text-right font-mono tabular-nums">
                      {classAggregates.overallAvg !== null
                        ? classAggregates.overallAvg.toFixed(2)
                        : '—'}
                    </td>
                    <td colSpan={2} className="border border-black p-1 text-center">
                      {legerRows.length} siswa
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="grid grid-cols-3 gap-6 mt-8 text-xs">
            <div>
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-14" />
              <p className="font-bold underline">{db.config.kepalaSekolah}</p>
              <p className="font-mono text-[11px]">
                {formatNipLabel(db.config.nipKepalaSekolah)}
              </p>
            </div>
            <div>
              <p>Mengetahui,</p>
              <p>Waka Urusan Kurikulum</p>
              <div className="h-14" />
              <p className="font-bold underline">{db.config.wakaKurikulum}</p>
              <p className="font-mono text-[11px]">
                {formatNipLabel(db.config.nipWakaKurikulum)}
              </p>
            </div>
            <div>
              <p>
                {db.config.kota ? `${db.config.kota}, ` : ''}
                {formatPrintDateDMY()}
              </p>
              <p>Wali Kelas {currentClass.nama}</p>
              <div className="h-14" />
              <p className="font-bold underline">{currentClass.waliKelas}</p>
              <p className="font-mono text-[11px]">
                {formatNipLabel(currentClass.nipWaliKelas)}
              </p>
            </div>
          </div>
        </div>
      </PrintPreviewModal>
    </div>
  );
}
