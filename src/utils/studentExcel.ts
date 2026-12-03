import * as XLSX from 'xlsx';
import type { Classroom, Student } from '../types/curriculum.ts';
import { sortStudentsByAbsen } from './studentOrder.ts';

export interface ColumnMapping {
  absenCol: number | null;
  nisCol: number | null;
  nisnCol: number | null;
  namaCol: number | null;
  genderCol: number | null;
  classCol: number | null;
}

export interface ParsedGridResult {
  headers: string[];
  dataRows: string[][];
  hasHeaderRow: boolean;
  mapping: ColumnMapping;
}

export function normalizeGender(raw: string): 'L' | 'P' {
  const val = raw.trim().toLowerCase();
  if (
    val === 'p' ||
    val === 'pr' ||
    val === 'perempuan' ||
    val === 'wanita' ||
    val === 'f' ||
    val === 'female'
  ) {
    return 'P';
  }
  return 'L';
}

export function downloadStudentTemplateXLSX(classes: Classroom[]): void {
  const sampleClass1 = classes[0]?.nama ?? 'VII-A';
  const sampleClass2 = classes[1]?.nama ?? sampleClass1;

  const sheetData = [
    ['No', 'NIS', 'NISN', 'Nama Lengkap', 'L/P', 'Kelas'],
    ['1', '26051', '0134508801', 'Contoh: Anisa Rahmawati', 'P', sampleClass1],
    ['2', '26052', '0134508802', 'Contoh: Bima Sakti Pratama', 'L', sampleClass1],
    ['1', '26053', '0134508803', 'Contoh: Citra Dewi Lestari', 'P', sampleClass2],
  ];

  const guideData = [
    ['PANDUAN PENGISIAN TEMPLATE DATA SISWA'],
    [''],
    ['Kolom', 'Keterangan', 'Wajib?'],
    ['No', 'Nomor urut absen siswa di kelasnya (1, 2, 3, ...). Kosongkan jika ingin diurutkan otomatis sesuai abjad nama.', 'Opsional'],
    ['NIS', 'Nomor Induk Siswa sekolah (boleh dikosongkan)', 'Opsional'],
    ['NISN', 'Nomor Induk Siswa Nasional 10 digit (disarankan format teks agar angka 0 di depan tidak hilang)', 'Opsional'],
    ['Nama Lengkap', 'Nama lengkap siswa sesuai daftar absensi/Dapodik', 'Wajib'],
    ['L/P', 'Isi dengan L (Laki-laki) atau P (Perempuan)', 'Opsional (default L)'],
    ['Kelas', 'Nama kelas seperti VII-A, VII-B, VIII-A. Jika nama kelas belum ada, sistem dapat membuatnya otomatis.', 'Opsional jika memilih kelas tujuan saat impor'],
  ];

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.aoa_to_sheet(sheetData);
  wsData['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 16 },
    { wch: 34 },
    { wch: 8 },
    { wch: 14 },
  ];

  const wsGuide = XLSX.utils.aoa_to_sheet(guideData);
  wsGuide['!cols'] = [{ wch: 18 }, { wch: 68 }, { wch: 28 }];

  XLSX.utils.book_append_sheet(wb, wsData, 'Data Siswa');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan');
  XLSX.writeFile(wb, 'Template_Impor_Siswa.xlsx');
}

export function exportStudentsXLSX(
  students: Student[],
  classes: Classroom[],
  filterClassId: string,
): void {
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const wb = XLSX.utils.book_new();

  const buildRows = (list: Student[]) => [
    ['No', 'NIS', 'NISN', 'Nama Lengkap', 'L/P', 'Kelas'],
    ...list.map((s, idx) => [
      s.noAbsen ?? idx + 1,
      s.nis || '',
      s.nisn || '',
      s.nama,
      s.jenisKelamin,
      classMap.get(s.classId)?.nama ?? '-',
    ]),
  ];

  const colWidths = [
    { wch: 6 },
    { wch: 14 },
    { wch: 16 },
    { wch: 34 },
    { wch: 8 },
    { wch: 14 },
  ];

  if (filterClassId) {
    const cls = classMap.get(filterClassId);
    const list = sortStudentsByAbsen(
      students.filter((s) => s.classId === filterClassId),
    );
    const ws = XLSX.utils.aoa_to_sheet(buildRows(list));
    ws['!cols'] = colWidths;
    const sheetName = (cls?.nama ?? 'Siswa').slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, `Master_Siswa_Kelas_${cls?.nama ?? 'Terpilih'}.xlsx`);
    return;
  }

  const orderedAll: Student[] = [];
  for (const cls of classes) {
    orderedAll.push(
      ...sortStudentsByAbsen(students.filter((s) => s.classId === cls.id)),
    );
  }
  const wsAll = XLSX.utils.aoa_to_sheet(buildRows(orderedAll));
  wsAll['!cols'] = colWidths;
  XLSX.utils.book_append_sheet(wb, wsAll, 'Semua Siswa');

  for (const cls of classes) {
    const list = sortStudentsByAbsen(
      students.filter((s) => s.classId === cls.id),
    );
    if (list.length === 0) continue;
    const wsCls = XLSX.utils.aoa_to_sheet(buildRows(list));
    wsCls['!cols'] = colWidths;
    const safeName = `Kelas ${cls.nama}`.replace(/[\\/?*[\]:]/g, '-').slice(0, 31);
    XLSX.utils.book_append_sheet(wb, wsCls, safeName);
  }

  XLSX.writeFile(wb, 'Master_Data_Siswa_Semua_Kelas.xlsx');
}

function cleanGrid(rawRows: unknown[][]): string[][] {
  return rawRows
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((cell) => cell !== ''));
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedGridResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', raw: false });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    return {
      headers: [],
      dataRows: [],
      hasHeaderRow: false,
      mapping: { absenCol: null, nisCol: null, nisnCol: null, namaCol: null, genderCol: null, classCol: null },
    };
  }
  const sheet = wb.Sheets[firstSheetName];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const grid = cleanGrid(aoa);
  return analyzeGrid(grid);
}

export function parsePastedText(rawText: string): ParsedGridResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');

  if (lines.length === 0) {
    return {
      headers: [],
      dataRows: [],
      hasHeaderRow: false,
      mapping: { absenCol: null, nisCol: null, nisnCol: null, namaCol: null, genderCol: null, classCol: null },
    };
  }

  const sample = lines.slice(0, 5).join('\n');
  const delimiter = sample.includes('\t')
    ? '\t'
    : sample.includes(';')
      ? ';'
      : ',';

  const grid = lines.map((line) =>
    line.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '').trim()),
  );
  return analyzeGrid(grid);
}

export function analyzeGrid(grid: string[][]): ParsedGridResult {
  if (grid.length === 0) {
    return {
      headers: [],
      dataRows: [],
      hasHeaderRow: false,
      mapping: { absenCol: null, nisCol: null, nisnCol: null, namaCol: null, genderCol: null, classCol: null },
    };
  }

  const maxCols = Math.max(...grid.map((r) => r.length));
  const padded = grid.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });

  const firstRowLower = padded[0].map((c) => c.toLowerCase());
  const headerKeywords = [
    'nama',
    'siswa',
    'peserta didik',
    'nis',
    'nisn',
    'nipd',
    'kelas',
    'rombel',
    'l/p',
    'jk',
    'jenis kelamin',
    'kelamin',
    'no',
  ];

  const matchedHeaderCount = firstRowLower.filter((cell) =>
    headerKeywords.some((kw) => cell === kw || cell.includes(kw)),
  ).length;

  const hasHeaderRow = matchedHeaderCount >= 1 && padded.length > 1;
  const headers = hasHeaderRow
    ? padded[0].map((h, i) => h || `Kolom ${i + 1}`)
    : Array.from({ length: maxCols }, (_, i) => `Kolom ${i + 1}`);
  const dataRows = hasHeaderRow ? padded.slice(1) : padded;

  const mapping: ColumnMapping = {
    absenCol: null,
    nisCol: null,
    nisnCol: null,
    namaCol: null,
    genderCol: null,
    classCol: null,
  };

  if (hasHeaderRow) {
    firstRowLower.forEach((h, idx) => {
      if (mapping.nisnCol === null && h.includes('nisn')) {
        mapping.nisnCol = idx;
      } else if (
        mapping.nisCol === null &&
        (h === 'nis' || h.includes('nipd') || (h.includes('nis') && !h.includes('nisn')))
      ) {
        mapping.nisCol = idx;
      } else if (
        mapping.absenCol === null &&
        (h === 'no' ||
          h === 'no.' ||
          h.includes('absen') ||
          h === 'no urut' ||
          h === 'no. urut' ||
          h === 'urut')
      ) {
        mapping.absenCol = idx;
      } else if (
        mapping.namaCol === null &&
        (h.includes('nama') || h.includes('peserta didik') || h === 'siswa')
      ) {
        mapping.namaCol = idx;
      } else if (
        mapping.genderCol === null &&
        (h === 'l/p' || h === 'jk' || h.includes('kelamin') || h.includes('gender'))
      ) {
        mapping.genderCol = idx;
      } else if (
        mapping.classCol === null &&
        (h.includes('kelas') || h.includes('rombel'))
      ) {
        mapping.classCol = idx;
      }
    });
  } else {
    // Heuristic detection when pasting rows without header
    if (maxCols === 1) {
      mapping.namaCol = 0;
    } else if (maxCols === 2) {
      const col0Numeric = dataRows.filter((r) => /^\d+$/.test(r[0])).length;
      if (col0Numeric >= dataRows.length * 0.6) {
        mapping.nisCol = 0;
        mapping.namaCol = 1;
      } else {
        mapping.namaCol = 0;
        const col1Gender = dataRows.filter((r) => /^(l|p|laki|perempuan)$/i.test(r[1])).length;
        if (col1Gender >= dataRows.length * 0.6) {
          mapping.genderCol = 1;
        } else {
          mapping.classCol = 1;
        }
      }
    } else {
      for (let c = 0; c < maxCols; c++) {
        const vals = dataRows.map((r) => r[c]).filter(Boolean);
        if (vals.length === 0) continue;

        const isTenDigit = vals.every((v) => /^\d{9,12}$/.test(v));
        const isShortDigit = vals.every((v) => /^\d{3,8}$/.test(v));
        const isRowNumber =
          c === 0 &&
          vals.every((v, idx) => Number(v) === idx + 1) &&
          maxCols >= 3;
        const isGender = vals.every((v) =>
          /^(l|p|lk|pr|laki-laki|perempuan)$/i.test(v),
        );
        const isClass = vals.every((v) =>
          /^(vii|viii|ix|x|xi|xii|7|8|9|10|11|12)[-\s]?[a-z0-9]{1,3}$/i.test(v),
        );

        if (isRowNumber) {
          if (mapping.absenCol === null) mapping.absenCol = c;
          continue;
        }
        if (isGender && mapping.genderCol === null) {
          mapping.genderCol = c;
        } else if (isTenDigit && mapping.nisnCol === null) {
          mapping.nisnCol = c;
        } else if (isShortDigit && mapping.nisCol === null) {
          mapping.nisCol = c;
        } else if (isClass && mapping.classCol === null) {
          mapping.classCol = c;
        } else if (mapping.namaCol === null) {
          mapping.namaCol = c;
        }
      }
    }
  }

  return { headers, dataRows, hasHeaderRow, mapping };
}
