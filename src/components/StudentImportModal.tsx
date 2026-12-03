import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import type { Classroom, Student } from '../types/curriculum.ts';
import {
  type ColumnMapping,
  downloadStudentTemplateXLSX,
  normalizeGender,
  type ParsedGridResult,
  parsePastedText,
  parseSpreadsheetFile,
} from '../utils/studentExcel.ts';
import { normalizeNoAbsen } from '../utils/studentOrder.ts';
import { Modal } from './UiPrimitives.tsx';

interface StudentImportModalProps {
  open: boolean;
  onClose: () => void;
  classes: Classroom[];
  existingStudents: Student[];
  defaultClassId: string;
  onImport: (payload: {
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
}

type InputSourceMode = 'file' | 'paste';

export function StudentImportModal({
  open,
  onClose,
  classes,
  existingStudents,
  defaultClassId,
  onImport,
}: StudentImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceMode, setSourceMode] = useState<InputSourceMode>('file');
  const [fileName, setFileName] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const [parsed, setParsed] = useState<ParsedGridResult | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({
    absenCol: null,
    nisCol: null,
    nisnCol: null,
    namaCol: null,
    genderCol: null,
    classCol: null,
  });

  const [classMode, setClassMode] = useState<'single' | 'from_column'>('single');
  const [targetClassId, setTargetClassId] = useState<string>(
    defaultClassId || classes[0]?.id || '',
  );
  const [autoCreateClasses, setAutoCreateClasses] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [importing, setImporting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTargetClassId(defaultClassId || classes[0]?.id || '');
    }
  }, [open, defaultClassId, classes]);

  const resetAll = () => {
    setFileName('');
    setPasteText('');
    setParsed(null);
    setParseError(null);
  };

  const applyParsedResult = (result: ParsedGridResult) => {
    setParsed(result);
    setMapping(result.mapping);
    if (result.mapping.classCol !== null) {
      setClassMode('from_column');
    } else {
      setClassMode('single');
    }
    setParseError(null);
  };

  const handleFile = async (file: File) => {
    try {
      setFileName(file.name);
      const res = await parseSpreadsheetFile(file);
      if (res.dataRows.length === 0) {
        setParseError('File kosong atau tidak berisi baris data siswa.');
        setParsed(null);
        return;
      }
      applyParsedResult(res);
    } catch {
      setParseError(
        'Gagal membaca file. Pastikan file berformat .xlsx, .xls, atau .csv yang valid.',
      );
      setParsed(null);
    }
  };

  const handlePasteChange = (val: string) => {
    setPasteText(val);
    if (!val.trim()) {
      setParsed(null);
      setParseError(null);
      return;
    }
    const res = parsePastedText(val);
    applyParsedResult(res);
  };

  const previewItems = useMemo(() => {
    if (!parsed || mapping.namaCol === null) return [];
    const targetClassObj = classes.find((c) => c.id === targetClassId);

    return parsed.dataRows
      .map((row, idx) => {
        const nama = (row[mapping.namaCol!] ?? '').trim();
        if (!nama) return null;
        const noAbsen =
          mapping.absenCol !== null
            ? normalizeNoAbsen(row[mapping.absenCol])
            : undefined;
        const nis =
          mapping.nisCol !== null ? (row[mapping.nisCol] ?? '').trim() : '';
        const nisn =
          mapping.nisnCol !== null ? (row[mapping.nisnCol] ?? '').trim() : '';
        const jenisKelamin =
          mapping.genderCol !== null
            ? normalizeGender(row[mapping.genderCol] ?? '')
            : ('L' as const);
        const rawClassName =
          classMode === 'from_column' && mapping.classCol !== null
            ? (row[mapping.classCol] ?? '').trim()
            : '';

        const resolvedClassName =
          rawClassName || targetClassObj?.nama || '-';
        const matchedClass = classes.find(
          (c) =>
            c.nama.trim().toLowerCase() ===
            resolvedClassName.replace(/^kelas\s+/i, '').trim().toLowerCase(),
        );

        const isDuplicate = existingStudents.some((ex) => {
          if (nisn && ex.nisn && ex.nisn === nisn) return true;
          if (
            nis &&
            ex.nis &&
            ex.nis === nis &&
            matchedClass &&
            ex.classId === matchedClass.id
          ) {
            return true;
          }
          if (matchedClass && ex.classId === matchedClass.id) {
            return ex.nama.trim().toLowerCase() === nama.toLowerCase();
          }
          return false;
        });

        return {
          rowNum: idx + 1,
          noAbsen,
          nis,
          nisn,
          nama,
          jenisKelamin,
          className: rawClassName || undefined,
          resolvedClassName,
          isNewClass:
            classMode === 'from_column' &&
            Boolean(rawClassName) &&
            !matchedClass,
          isDuplicate,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [parsed, mapping, classMode, targetClassId, classes, existingStudents]);

  const readyToImportCount = useMemo(() => {
    if (skipDuplicates) {
      return previewItems.filter((i) => !i.isDuplicate).length;
    }
    return previewItems.length;
  }, [previewItems, skipDuplicates]);

  const duplicateCount = previewItems.filter((i) => i.isDuplicate).length;

  const handleConfirmImport = async () => {
    if (previewItems.length === 0) return;
    setImporting(true);
    try {
      await onImport({
        classId: targetClassId || classes[0]?.id,
        autoCreateClasses,
        skipDuplicates,
        rows: previewItems.map((item) => ({
          noAbsen: item.noAbsen,
          nis: item.nis,
          nisn: item.nisn,
          nama: item.nama,
          jenisKelamin: item.jenisKelamin,
          className: item.className,
        })),
      });
      resetAll();
      onClose();
    } finally {
      setImporting(false);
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
      title="Impor Data Siswa (Excel / CSV)"
      subtitle="Unggah file Excel/CSV atau tempel langsung dari Excel. Kolom terdeteksi otomatis."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Step 1: Template shortcut + Mode switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => {
                setSourceMode('file');
                setParseError(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
                  applyParsedResult(parsePastedText(pasteText));
                } else {
                  setParsed(null);
                }
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                sourceMode === 'paste'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tempel Langsung dari Excel
            </button>
          </div>

          <button
            type="button"
            onClick={() => downloadStudentTemplateXLSX(classes)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Template Excel (.xlsx)</span>
          </button>
        </div>

        {/* Step 2: File Dropzone OR Paste Box */}
        {sourceMode === 'file' ? (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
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
                if (f) handleFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                dragOver
                  ? 'border-teal-600 bg-teal-50/50'
                  : 'border-slate-300 hover:border-teal-500 hover:bg-slate-50/70'
              }`}
            >
              <FileSpreadsheet className="w-8 h-8 text-teal-700 mx-auto mb-2" />
              {fileName ? (
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {fileName}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Klik atau seret file lain untuk mengganti
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    Seret file Excel (.xlsx / .xls) atau CSV ke sini, atau{' '}
                    <span className="text-teal-700 underline">pilih file</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Mendukung ekspor Dapodik maupun template SiKurma (lintas kelas sekaligus)
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Salin blok sel dari Excel / Google Sheets lalu tempel di sini (boleh dengan atau tanpa baris judul kolom)
            </label>
            <textarea
              rows={5}
              value={pasteText}
              onChange={(e) => handlePasteChange(e.target.value)}
              placeholder={
                'NIS\tNISN\tNama Lengkap\tL/P\tKelas\n26051\t0134508801\tAnisa Rahmawati\tP\tVII-A\n26052\t0134508802\tBima Sakti\tL\tVII-A'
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

        {/* Step 3: Column Mapping + Class Target + Preview */}
        {parsed && parsed.dataRows.length > 0 && (
          <div className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800">
                  Pemetaan Kolom Otomatis
                </p>
                <span className="text-xs text-slate-500 tabular-nums">
                  {parsed.dataRows.length} baris terbaca
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    ['absenCol', 'No. Absen'],
                    ['namaCol', 'Nama Siswa *'],
                    ['nisCol', 'NIS'],
                    ['nisnCol', 'NISN'],
                    ['genderCol', 'L/P'],
                    ['classCol', 'Kelas'],
                  ] as Array<[keyof ColumnMapping, string]>
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {label}
                    </label>
                    <select
                      value={mapping[key] === null ? '' : String(mapping[key])}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [key]:
                            e.target.value === ''
                              ? null
                              : Number(e.target.value),
                        }))
                      }
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="">— Tidak ada —</option>
                      {columnOptions.map((colName, idx) => (
                        <option key={idx} value={String(idx)}>
                          {colName}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {/* Class assignment option */}
              <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="classMode"
                      checked={classMode === 'single'}
                      onChange={() => setClassMode('single')}
                      className="text-teal-700 focus:ring-teal-600"
                    />
                    <span>Masukkan semua ke kelas:</span>
                  </label>
                  <select
                    disabled={classMode !== 'single'}
                    value={targetClassId}
                    onChange={(e) => setTargetClassId(e.target.value)}
                    className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md disabled:opacity-50"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Kelas {c.nama}
                      </option>
                    ))}
                  </select>

                  {mapping.classCol !== null && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="classMode"
                        checked={classMode === 'from_column'}
                        onChange={() => setClassMode('from_column')}
                        className="text-teal-700 focus:ring-teal-600"
                      />
                      <span>Ikuti kolom Kelas di file</span>
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  {classMode === 'from_column' && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoCreateClasses}
                        onChange={(e) => setAutoCreateClasses(e.target.checked)}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span>Buat kelas otomatis</span>
                    </label>
                  )}
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span>Lewati duplikat</span>
                  </label>
                </div>
              </div>
            </div>

            {mapping.namaCol === null ? (
              <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Pilih kolom <strong>Nama Siswa</strong> pada dropdown di atas agar pratinjau dapat ditampilkan.
                </span>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700">
                    Pratinjau Data Siswa ({previewItems.length} baris valid)
                  </span>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{readyToImportCount} siap diimpor</span>
                    </span>
                    {duplicateCount > 0 && (
                      <span className="text-amber-700">
                        {duplicateCount} sudah terdaftar
                      </span>
                    )}
                  </div>
                </div>

                <div className="max-h-56 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-white border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 px-3 w-10 text-center">No</th>
                        <th className="py-2 px-3">NIS</th>
                        <th className="py-2 px-3">NISN</th>
                        <th className="py-2 px-3">Nama Lengkap</th>
                        <th className="py-2 px-3 text-center">L/P</th>
                        <th className="py-2 px-3">Kelas</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewItems.slice(0, 60).map((item) => (
                        <tr
                          key={item.rowNum}
                          className={
                            item.isDuplicate && skipDuplicates
                              ? 'bg-slate-50 text-slate-400'
                              : ''
                          }
                        >
                          <td className="py-1.5 px-3 text-center font-mono tabular-nums">
                            {item.noAbsen ?? item.rowNum}
                          </td>
                          <td className="py-1.5 px-3 font-mono tabular-nums">
                            {item.nis || '—'}
                          </td>
                          <td className="py-1.5 px-3 font-mono tabular-nums">
                            {item.nisn || '—'}
                          </td>
                          <td className="py-1.5 px-3 font-medium text-slate-800">
                            {item.nama}
                          </td>
                          <td className="py-1.5 px-3 text-center">
                            {item.jenisKelamin}
                          </td>
                          <td className="py-1.5 px-3">
                            {item.resolvedClassName}
                            {item.isNewClass && autoCreateClasses && (
                              <span className="text-teal-700 ml-1">(baru)</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3">
                            {item.isDuplicate ? (
                              <span className="text-amber-700">
                                {skipDuplicates ? 'Dilewati (duplikat)' : 'Duplikat'}
                              </span>
                            ) : (
                              <span className="text-teal-700">Siap</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => {
              resetAll();
              onClose();
            }}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={importing || readyToImportCount === 0}
            onClick={handleConfirmImport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400"
          >
            <Upload className="w-4 h-4" />
            <span>
              {importing
                ? 'Mengimpor...'
                : `Impor ${readyToImportCount} Siswa`}
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
