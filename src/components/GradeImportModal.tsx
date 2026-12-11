import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Sparkles,
} from 'lucide-react';
import type {
  AssessmentColumn,
  Classroom,
  SchoolConfig,
  Student,
  Subject,
} from '../types/curriculum.ts';
import type { StudentSubjectSummary } from '../utils/calculations.ts';
import {
  exportGradesXLSX,
  JENIS_SHORT_LABEL,
  normalizeStudentNameKey,
  parseGradePastedText,
  parseGradeSpreadsheetFile,
  parseScoreCellValue,
  stripLeadingZeros,
  type GradeSheetColumnMapping,
  type ParsedGradeSheetResult,
} from '../utils/gradeExcel.ts';
import { Modal } from './UiPrimitives.tsx';

interface GradeImportModalProps {
  open: boolean;
  onClose: () => void;
  config: SchoolConfig;
  classroom: Classroom;
  subject: Subject;
  teacherName: string;
  students: Array<{
    absenNo: number;
    student: Student;
    summary: StudentSubjectSummary;
    draftRow: Record<string, string>;
    catatanGuru: string;
  }>;
  orderedCols: AssessmentColumn[];
  hasKatrol: boolean;
  onCreateDefaultAssessments: () => Promise<void>;
  onApplyImport: (
    updates: Array<{
      studentId: string;
      scores: Record<string, string>;
      catatanGuru?: string;
    }>,
    stats: { matchedStudents: number; updatedCells: number },
  ) => Promise<void>;
}

interface PreviewRow {
  rowIndex: number;
  rawName: string;
  rawNis: string;
  rawNisn: string;
  rawAbsen: string;
  matchedStudent: Student | null;
  matchedBy: 'NIS' | 'NISN' | 'Nama' | 'Urutan' | null;
  parsedScores: Record<
    string,
    { raw: string; value: number | null; empty: boolean; error?: string }
  >;
  catatanVal?: string;
  hasScoreError: boolean;
  validScoreCount: number;
}

export function GradeImportModal({
  open,
  onClose,
  config,
  classroom,
  subject,
  teacherName,
  students,
  orderedCols,
  hasKatrol,
  onCreateDefaultAssessments,
  onApplyImport,
}: GradeImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sourceMode, setSourceMode] = useState<'file' | 'paste'>('file');
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [parsed, setParsed] = useState<ParsedGradeSheetResult | null>(null);
  const [mapping, setMapping] = useState<GradeSheetColumnMapping>({
    absenCol: null,
    nisCol: null,
    nisnCol: null,
    namaCol: null,
    catatanCol: null,
    assessmentCols: {},
  });
  const [fallbackByOrder, setFallbackByOrder] = useState(true);
  const [overwriteWithEmpty, setOverwriteWithEmpty] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [creatingCols, setCreatingCols] = useState(false);

  const resetAll = () => {
    setFileName('');
    setPasteText('');
    setParsed(null);
    setParseError(null);
    setMapping({
      absenCol: null,
      nisCol: null,
      nisnCol: null,
      namaCol: null,
      catatanCol: null,
      assessmentCols: Object.fromEntries(orderedCols.map((c) => [c.id, null])),
    });
  };

  const applyParsedResult = (res: ParsedGradeSheetResult) => {
    if (res.dataRows.length === 0) {
      setParsed(null);
      setParseError('Tidak ada baris data nilai yang dapat dibaca dari file/teks.');
      return;
    }
    setParseError(null);
    setParsed(res);
    setMapping(res.mapping);
  };

  const handleFile = async (file: File) => {
    setFileName(file.name);
    try {
      const res = await parseGradeSpreadsheetFile(file, orderedCols);
      applyParsedResult(res);
    } catch {
      setParsed(null);
      setParseError(
        'Gagal membaca file. Pastikan file berformat .xlsx, .xls, atau .csv yang valid.',
      );
    }
  };

  const handlePasteChange = (text: string) => {
    setPasteText(text);
    if (!text.trim()) {
      setParsed(null);
      setParseError(null);
      return;
    }
    const res = parseGradePastedText(text, orderedCols);
    applyParsedResult(res);
  };

  const handleDownloadTemplate = (includeExistingScores: boolean) => {
    exportGradesXLSX({
      config,
      classroom,
      subject,
      teacherName,
      orderedCols,
      rows: students,
      hasKatrol,
      mode: 'template',
      includeExistingScores,
    });
  };

  const mappedAssessments = useMemo(
    () =>
      orderedCols.filter(
        (col) =>
          mapping.assessmentCols[col.id] !== null &&
          mapping.assessmentCols[col.id] !== undefined,
      ),
    [orderedCols, mapping.assessmentCols],
  );

  // Build lookup maps & preview rows
  const previewRows = useMemo<PreviewRow[]>(() => {
    if (!parsed) return [];

    const byNis = new Map<string, Student>();
    const byNisStripped = new Map<string, Student | 'AMBIGUOUS'>();
    const byNisn = new Map<string, Student>();
    const byNisnStripped = new Map<string, Student | 'AMBIGUOUS'>();
    const byName = new Map<string, Student>();
    const byAbsen = new Map<number, Student>();

    for (const item of students) {
      const stu = item.student;
      if (stu.nis.trim()) {
        const k = stu.nis.trim().toLowerCase();
        byNis.set(k, stu);
        const ks = stripLeadingZeros(k);
        byNisStripped.set(ks, byNisStripped.has(ks) ? 'AMBIGUOUS' : stu);
      }
      if (stu.nisn.trim()) {
        const k = stu.nisn.trim().toLowerCase();
        byNisn.set(k, stu);
        const ks = stripLeadingZeros(k);
        byNisnStripped.set(ks, byNisnStripped.has(ks) ? 'AMBIGUOUS' : stu);
      }
      const nameKey = normalizeStudentNameKey(stu.nama);
      if (nameKey && !byName.has(nameKey)) {
        byName.set(nameKey, stu);
      }
      byAbsen.set(item.absenNo, stu);
    }

    const usedStudentIds = new Set<string>();

    return parsed.dataRows.map((row, rowIndex) => {
      const cell = (idx: number | null | undefined) =>
        idx !== null && idx !== undefined ? (row[idx] ?? '').trim() : '';

      const rawNis = cell(mapping.nisCol);
      const rawNisn = cell(mapping.nisnCol);
      const rawName = cell(mapping.namaCol);
      const rawAbsen = cell(mapping.absenCol);

      let matchedStudent: Student | null = null;
      let matchedBy: PreviewRow['matchedBy'] = null;

      if (rawNis) {
        const k = rawNis.toLowerCase();
        const exact = byNis.get(k);
        const stripped = byNisStripped.get(stripLeadingZeros(k));
        const hit = exact ?? (stripped && stripped !== 'AMBIGUOUS' ? stripped : undefined);
        if (hit && !usedStudentIds.has(hit.id)) {
          matchedStudent = hit;
          matchedBy = 'NIS';
        }
      }

      if (!matchedStudent && rawNisn) {
        const k = rawNisn.toLowerCase();
        const exact = byNisn.get(k);
        const stripped = byNisnStripped.get(stripLeadingZeros(k));
        const hit = exact ?? (stripped && stripped !== 'AMBIGUOUS' ? stripped : undefined);
        if (hit && !usedStudentIds.has(hit.id)) {
          matchedStudent = hit;
          matchedBy = 'NISN';
        }
      }

      if (!matchedStudent && rawName) {
        const hit = byName.get(normalizeStudentNameKey(rawName));
        if (hit && !usedStudentIds.has(hit.id)) {
          matchedStudent = hit;
          matchedBy = 'Nama';
        }
      }

      if (!matchedStudent && fallbackByOrder) {
        const hasIdentityColumns =
          mapping.nisCol !== null ||
          mapping.nisnCol !== null ||
          mapping.namaCol !== null;
        if (!hasIdentityColumns) {
          const hit = students[rowIndex]?.student;
          if (hit && !usedStudentIds.has(hit.id)) {
            matchedStudent = hit;
            matchedBy = 'Urutan';
          }
        } else if (rawAbsen) {
          const numAbsen = Number(rawAbsen);
          const hit = !Number.isNaN(numAbsen) ? byAbsen.get(numAbsen) : undefined;
          if (hit && !usedStudentIds.has(hit.id)) {
            matchedStudent = hit;
            matchedBy = 'Urutan';
          }
        }
      }

      if (matchedStudent) {
        usedStudentIds.add(matchedStudent.id);
      }

      const parsedScores: PreviewRow['parsedScores'] = {};
      let hasScoreError = false;
      let validScoreCount = 0;

      for (const col of mappedAssessments) {
        const colIdx = mapping.assessmentCols[col.id];
        const rawVal = cell(colIdx);
        const parsedVal = parseScoreCellValue(rawVal);
        parsedScores[col.id] = { raw: rawVal, ...parsedVal };
        if (parsedVal.error) {
          hasScoreError = true;
        } else if (!parsedVal.empty || overwriteWithEmpty) {
          validScoreCount += 1;
        }
      }

      const catatanVal =
        mapping.catatanCol !== null ? cell(mapping.catatanCol) : undefined;

      return {
        rowIndex,
        rawName,
        rawNis,
        rawNisn,
        rawAbsen,
        matchedStudent,
        matchedBy,
        parsedScores,
        catatanVal,
        hasScoreError,
        validScoreCount,
      };
    });
  }, [
    parsed,
    students,
    mapping,
    mappedAssessments,
    fallbackByOrder,
    overwriteWithEmpty,
  ]);

  const summaryStats = useMemo(() => {
    const matchedRows = previewRows.filter((r) => r.matchedStudent !== null);
    const unmatchedRows = previewRows.filter((r) => r.matchedStudent === null);
    const errorCells = previewRows.reduce(
      (sum, r) =>
        sum +
        Object.values(r.parsedScores).filter((s) => Boolean(s.error)).length,
      0,
    );
    const updatedCells = matchedRows.reduce(
      (sum, r) => sum + r.validScoreCount,
      0,
    );
    return {
      matchedCount: matchedRows.length,
      unmatchedCount: unmatchedRows.length,
      errorCells,
      updatedCells,
    };
  }, [previewRows]);

  const canApply =
    !applying &&
    summaryStats.matchedCount > 0 &&
    (mappedAssessments.length > 0 || mapping.catatanCol !== null);

  const handleConfirmImport = async () => {
    if (!canApply) return;
    setApplying(true);
    try {
      const updates: Array<{
        studentId: string;
        scores: Record<string, string>;
        catatanGuru?: string;
      }> = [];

      for (const row of previewRows) {
        if (!row.matchedStudent) continue;
        const scoresPatch: Record<string, string> = {};
        let hasAnyChange = false;

        for (const col of mappedAssessments) {
          const cellRes = row.parsedScores[col.id];
          if (!cellRes || cellRes.error) continue;
          if (!cellRes.empty && cellRes.value !== null) {
            scoresPatch[col.id] = String(cellRes.value);
            hasAnyChange = true;
          } else if (cellRes.empty && overwriteWithEmpty) {
            scoresPatch[col.id] = '';
            hasAnyChange = true;
          }
        }

        const hasCatatan =
          mapping.catatanCol !== null &&
          row.catatanVal !== undefined &&
          (row.catatanVal !== '' || overwriteWithEmpty);

        if (hasAnyChange || hasCatatan) {
          updates.push({
            studentId: row.matchedStudent.id,
            scores: scoresPatch,
            ...(hasCatatan ? { catatanGuru: (row.catatanVal ?? '').slice(0, 300) } : {}),
          });
        }
      }

      await onApplyImport(updates, {
        matchedStudents: updates.length,
        updatedCells: summaryStats.updatedCells,
      });
      resetAll();
      onClose();
    } finally {
      setApplying(false);
    }
  };

  const columnOptions = parsed?.headers ?? [];

  return (
    <Modal
      open={open}
      onClose={() => {
        resetAll();
        onClose();
      }}
      title={`Impor Nilai Excel — ${subject.nama}`}
      subtitle={`Kelas ${classroom.nama} (${students.length} siswa). Unduh format Excel siap isi atau unggah file nilai Anda.`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-5">
        {orderedCols.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-center space-y-3">
            <p className="text-sm font-semibold text-amber-950">
              Belum ada kolom asesmen untuk {subject.nama} di Kelas {classroom.nama}
            </p>
            <p className="text-xs text-amber-800 max-w-lg mx-auto">
              Buat kolom penilaian terlebih dahulu (TP 1, TP 2, LM 1, LM 2, PTS, SAS) agar template Excel memiliki kolom nilai yang sesuai.
            </p>
            <button
              type="button"
              disabled={creatingCols}
              onClick={async () => {
                setCreatingCols(true);
                try {
                  await onCreateDefaultAssessments();
                } finally {
                  setCreatingCols(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {creatingCols
                  ? 'Membuat Kolom Penilaian...'
                  : 'Buat Kolom Standar (TP, LM, PTS, SAS)'}
              </span>
            </button>
          </div>
        ) : (
          <>
            {/* Top Bar: Mode Switcher + Template Downloads */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start">
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode('file');
                    setParseError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sourceMode === 'file'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Unggah File (.xlsx / .csv)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode('paste');
                    setParseError(null);
                    if (pasteText.trim()) {
                      applyParsedResult(
                        parseGradePastedText(pasteText, orderedCols),
                      );
                    } else {
                      setParsed(null);
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sourceMode === 'paste'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tempel Tabel dari Excel
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Template Kosong (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Nilai Saat Ini (.xlsx)</span>
                </button>
              </div>
            </div>

            {/* Dropzone or Paste Area */}
            {sourceMode === 'file' ? (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                    e.target.value = '';
                  }}
                />
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) void handleFile(f);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                    dragOver
                      ? 'border-teal-600 bg-teal-50/50'
                      : 'border-slate-300 hover:border-teal-500 hover:bg-slate-50/70'
                  }`}
                >
                  <FileSpreadsheet className="w-8 h-8 text-emerald-700 mx-auto mb-2" />
                  {fileName ? (
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {fileName}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {parsed
                          ? `Sheet "${parsed.sheetName}" · ${parsed.dataRows.length} baris siswa terbaca. Klik untuk mengganti file.`
                          : 'Klik atau seret file lain untuk mengganti'}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        Seret file Excel (.xlsx / .xls) atau CSV ke sini, atau{' '}
                        <span className="text-teal-700 underline">
                          pilih file
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Mendukung file hasil &quot;Ekspor Excel&quot;, template siap isi, maupun daftar nilai Excel buatan sendiri.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Salin baris &amp; kolom dari Excel (termasuk header atau hanya angkanya) lalu tempel di bawah:
                </label>
                <textarea
                  rows={5}
                  value={pasteText}
                  onChange={(e) => handlePasteChange(e.target.value)}
                  placeholder={
                    'NIS\tNama Siswa\tTP 1\tTP 2\tPTS\n26051\tAnisa Rahmawati\t85\t88\t84\n26052\tBima Sakti\t78\t82\t80'
                  }
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            )}

            {parseError && (
              <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{parseError}</span>
              </div>
            )}

            {/* Column Mapping & Preview */}
            {parsed && parsed.dataRows.length > 0 && (
              <div className="space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
                  {/* Student identity mapping */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-semibold text-slate-800">
                        1. Pemetaan Identitas Siswa
                      </p>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {parsed.dataRows.length} baris terbaca
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(
                        [
                          { key: 'nisCol', label: 'Kolom NIS' },
                          { key: 'nisnCol', label: 'Kolom NISN' },
                          { key: 'namaCol', label: 'Kolom Nama Siswa' },
                          { key: 'absenCol', label: 'Kolom No Absen' },
                        ] as const
                      ).map((field) => (
                        <div key={field.key}>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            {field.label}
                          </label>
                          <select
                            value={mapping[field.key] ?? ''}
                            onChange={(e) => {
                              const val =
                                e.target.value === ''
                                  ? null
                                  : Number(e.target.value);
                              setMapping((prev) => ({
                                ...prev,
                                [field.key]: val,
                              }));
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                          >
                            <option value="">-- Tidak dipakai --</option>
                            {columnOptions.map((h, idx) => (
                              <option key={`${field.key}-${idx}`} value={idx}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Assessment columns mapping */}
                  <div className="pt-3 border-t border-slate-200">
                    <p className="text-xs font-semibold text-slate-800 mb-2">
                      2. Pemetaan Kolom Nilai Asesmen
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {orderedCols.map((col) => {
                        const selectedIdx = mapping.assessmentCols[col.id];
                        const isMapped =
                          selectedIdx !== null && selectedIdx !== undefined;
                        return (
                          <div
                            key={col.id}
                            className={`p-2 rounded-lg border ${
                              isMapped
                                ? 'bg-teal-50/60 border-teal-200'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
                              {col.nama}{' '}
                              <span className="font-normal text-slate-500">
                                ({JENIS_SHORT_LABEL[col.jenis]})
                              </span>
                            </label>
                            <select
                              value={selectedIdx ?? ''}
                              onChange={(e) => {
                                const val =
                                  e.target.value === ''
                                    ? null
                                    : Number(e.target.value);
                                setMapping((prev) => ({
                                  ...prev,
                                  assessmentCols: {
                                    ...prev.assessmentCols,
                                    [col.id]: val,
                                  },
                                }));
                              }}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                            >
                              <option value="">-- Tidak diimpor --</option>
                              {columnOptions.map((h, idx) => (
                                <option key={`${col.id}-${idx}`} value={idx}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}

                      <div
                        className={`p-2 rounded-lg border ${
                          mapping.catatanCol !== null
                            ? 'bg-teal-50/60 border-teal-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Catatan Guru (Opsional)
                        </label>
                        <select
                          value={mapping.catatanCol ?? ''}
                          onChange={(e) => {
                            const val =
                              e.target.value === ''
                                ? null
                                : Number(e.target.value);
                            setMapping((prev) => ({
                              ...prev,
                              catatanCol: val,
                            }));
                          }}
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        >
                          <option value="">-- Tidak diimpor --</option>
                          {columnOptions.map((h, idx) => (
                            <option key={`catatan-${idx}`} value={idx}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Options */}
                  <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center gap-3 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={fallbackByOrder}
                        onChange={(e) => setFallbackByOrder(e.target.checked)}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span>
                        Cocokkan lewat No Absen / urutan baris jika NIS &amp; Nama tidak terisi
                      </span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={overwriteWithEmpty}
                        onChange={(e) =>
                          setOverwriteWithEmpty(e.target.checked)
                        }
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span>Kosongkan nilai lama jika sel di Excel kosong</span>
                    </label>
                  </div>
                </div>

                {/* Preview Summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {summaryStats.matchedCount} siswa cocok
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-50 text-sky-800 border border-sky-200 font-medium tabular-nums">
                      {summaryStats.updatedCells} sel nilai siap diterapkan
                    </span>
                    {summaryStats.unmatchedCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                        {summaryStats.unmatchedCount} baris tidak cocok
                      </span>
                    )}
                    {summaryStats.errorCells > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-50 text-red-700 border border-red-200 font-medium">
                        {summaryStats.errorCells} nilai tidak valid (diabaikan)
                      </span>
                    )}
                  </div>
                </div>

                {/* Preview Table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="max-h-64 overflow-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 text-slate-600">
                        <tr>
                          <th className="py-2 px-3 w-10 text-center">No</th>
                          <th className="py-2 px-3">Siswa di Aplikasi</th>
                          <th className="py-2 px-3">Cocok Via</th>
                          {mappedAssessments.map((col) => (
                            <th
                              key={col.id}
                              className="py-2 px-3 text-right whitespace-nowrap"
                            >
                              {col.nama}
                            </th>
                          ))}
                          {mapping.catatanCol !== null && (
                            <th className="py-2 px-3">Catatan</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {previewRows.slice(0, 60).map((r) => (
                          <tr
                            key={r.rowIndex}
                            className={
                              r.matchedStudent
                                ? 'bg-white'
                                : 'bg-amber-50/40 text-slate-500'
                            }
                          >
                            <td className="py-1.5 px-3 text-center font-mono text-slate-400">
                              {r.rowIndex + 1}
                            </td>
                            <td className="py-1.5 px-3">
                              {r.matchedStudent ? (
                                <div>
                                  <p className="font-medium text-slate-900">
                                    {r.matchedStudent.nama}
                                  </p>
                                  <p className="text-[11px] font-mono text-slate-400">
                                    NIS {r.matchedStudent.nis || '-'}
                                  </p>
                                </div>
                              ) : (
                                <div>
                                  <p className="text-amber-800 font-medium">
                                    Tidak cocok:{' '}
                                    {r.rawName || r.rawNis || r.rawNisn || '(Kosong)'}
                                  </p>
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-3">
                              {r.matchedBy ? (
                                <span className="inline-block px-1.5 py-0.5 text-[11px] rounded bg-teal-50 text-teal-800 border border-teal-200">
                                  {r.matchedBy}
                                </span>
                              ) : (
                                <span className="text-[11px] text-amber-700">
                                  Dilewati
                                </span>
                              )}
                            </td>
                            {mappedAssessments.map((col) => {
                              const cell = r.parsedScores[col.id];
                              if (!cell) {
                                return (
                                  <td
                                    key={col.id}
                                    className="py-1.5 px-3 text-right text-slate-400"
                                  >
                                    —
                                  </td>
                                );
                              }
                              if (cell.error) {
                                return (
                                  <td
                                    key={col.id}
                                    className="py-1.5 px-3 text-right text-red-600 font-medium"
                                    title={cell.error}
                                  >
                                    {cell.error}
                                  </td>
                                );
                              }
                              if (cell.empty) {
                                return (
                                  <td
                                    key={col.id}
                                    className="py-1.5 px-3 text-right text-slate-400 font-mono"
                                  >
                                    {overwriteWithEmpty ? '(kosongkan)' : '—'}
                                  </td>
                                );
                              }
                              const below = cell.value! < subject.kktp;
                              return (
                                <td
                                  key={col.id}
                                  className={`py-1.5 px-3 text-right font-mono font-medium tabular-nums ${
                                    below ? 'text-amber-700' : 'text-slate-900'
                                  }`}
                                >
                                  {cell.value}
                                </td>
                              );
                            })}
                            {mapping.catatanCol !== null && (
                              <td className="py-1.5 px-3 text-slate-600 max-w-[180px] truncate">
                                {r.catatanVal || '—'}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {previewRows.length > 60 && (
                    <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
                      Menampilkan 60 baris pertama dari {previewRows.length} baris. Semua baris yang cocok akan diterapkan.
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => {
              resetAll();
              onClose();
            }}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!canApply}
            onClick={() => void handleConfirmImport()}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
          >
            {applying
              ? 'Menyimpan Nilai...'
              : `Terapkan & Simpan (${summaryStats.matchedCount} Siswa)`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
