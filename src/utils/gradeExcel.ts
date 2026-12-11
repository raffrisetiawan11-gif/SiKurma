import * as XLSX from 'xlsx';
import type {
  AssessmentColumn,
  AssessmentType,
  Classroom,
  SchoolConfig,
  Student,
  Subject,
} from '../types/curriculum.ts';
import type { StudentSubjectSummary } from './calculations.ts';

export const JENIS_SHORT_LABEL: Record<AssessmentType, string> = {
  formatif: 'Formatif',
  sumatif_lm: 'Sumatif LM',
  sumatif_tengah: 'PTS/STS',
  sumatif_akhir: 'SAS',
};

export interface GradeExportRow {
  absenNo: number;
  student: Student;
  summary: StudentSubjectSummary;
  draftRow: Record<string, string>;
  catatanGuru: string;
}

export interface GradeSheetColumnMapping {
  absenCol: number | null;
  nisCol: number | null;
  nisnCol: number | null;
  namaCol: number | null;
  catatanCol: number | null;
  /** Maps AssessmentColumn.id -> Excel column index (or null if unmapped) */
  assessmentCols: Record<string, number | null>;
}

export interface ParsedGradeSheetResult {
  sheetName: string;
  headers: string[];
  dataRows: string[][];
  hasHeaderRow: boolean;
  headerRowIndex: number;
  mapping: GradeSheetColumnMapping;
}

function sanitizeSheetFilePart(raw: string): string {
  return raw.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

export function buildAssessmentExcelHeaders(
  orderedCols: AssessmentColumn[],
): Array<{ col: AssessmentColumn; header: string }> {
  const seen = new Map<string, number>();
  return orderedCols.map((col) => {
    const base = `${col.nama.trim()} [${JENIS_SHORT_LABEL[col.jenis]}]`;
    const count = seen.get(base.toLowerCase()) ?? 0;
    seen.set(base.toLowerCase(), count + 1);
    const header = count === 0 ? base : `${base} (${count + 1})`;
    return { col, header };
  });
}

function setCellAsText(ws: XLSX.WorkSheet, rowIdx: number, colIdx: number): void {
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cell = ws[addr];
  if (cell) {
    cell.t = 's';
    cell.v = String(cell.v ?? '');
    cell.z = '@';
  }
}

function parseNumericScoreOrEmpty(raw: string | undefined): number | '' {
  if (raw === undefined) return '';
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return '';
  const num = Number(trimmed);
  if (Number.isNaN(num)) return '';
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
}

export function exportGradesXLSX(params: {
  config: SchoolConfig;
  classroom: Classroom;
  subject: Subject;
  teacherName: string;
  orderedCols: AssessmentColumn[];
  rows: GradeExportRow[];
  hasKatrol: boolean;
  mode?: 'full' | 'template';
  includeExistingScores?: boolean;
}): void {
  const {
    config,
    classroom,
    subject,
    teacherName,
    orderedCols,
    rows,
    hasKatrol,
    mode = 'full',
    includeExistingScores = true,
  } = params;

  const assessmentHeaders = buildAssessmentExcelHeaders(orderedCols);
  const isTemplate = mode === 'template';

  const summaryHeaders = isTemplate
    ? []
    : [
        'Rata Formatif [Otomatis]',
        'Rata Sumatif LM [Otomatis]',
        'Rata PTS/STS [Otomatis]',
        'Sumatif Akhir [Otomatis]',
        'Nilai Murni [Otomatis]',
        ...(hasKatrol ? ['Nilai Katrol [Otomatis]'] : []),
        'Nilai Akhir [Otomatis]',
        'Status KKTP [Otomatis]',
      ];

  const tableHeaders = [
    'No',
    'NIS',
    'NISN',
    'Nama Siswa',
    'L/P',
    ...assessmentHeaders.map((h) => h.header),
    'Catatan Guru',
    ...summaryHeaders,
  ];

  const titleBanner = isTemplate
    ? `TEMPLATE PENGISIAN NILAI ${subject.nama.toUpperCase()} — KELAS ${classroom.nama}`
    : `DAFTAR NILAI ${subject.nama.toUpperCase()} — KELAS ${classroom.nama}`;

  const infoBanner = `${config.namaSekolah} | TA ${config.tahunAjaran} (${config.semester}) | Guru: ${teacherName} | KKTP: ${subject.kktp} | Bobot F:${subject.bobotFormatif}% LM:${subject.bobotSumatifLM}% PTS:${subject.bobotSumatifTengah ?? 0}% SAS:${subject.bobotSumatifAkhir}%`;

  const hintBanner =
    'Petunjuk: Isi nilai angka 0–100 pada kolom asesmen (desimal boleh pakai titik atau koma). Jangan ubah kolom NIS, NISN, dan Nama Siswa agar impor otomatis akurat.';

  const dataAoa: Array<Array<string | number>> = rows.map(
    ({ absenNo, student, summary, draftRow, catatanGuru }) => {
      const scoreCells = assessmentHeaders.map(({ col }) =>
        includeExistingScores ? parseNumericScoreOrEmpty(draftRow[col.id]) : '',
      );

      const summaryCells: Array<string | number> = isTemplate
        ? []
        : [
            summary.avgFormatif !== null ? Number(summary.avgFormatif.toFixed(1)) : '',
            summary.avgSumatifLM !== null ? Number(summary.avgSumatifLM.toFixed(1)) : '',
            summary.avgSumatifTengah !== null ? Number(summary.avgSumatifTengah.toFixed(1)) : '',
            summary.avgSumatifAkhir !== null ? Number(summary.avgSumatifAkhir.toFixed(1)) : '',
            summary.nilaiMurni !== null ? Number(summary.nilaiMurni.toFixed(1)) : '',
            ...(hasKatrol
              ? [
                  summary.katrolScore !== null
                    ? Number(summary.katrolScore.toFixed(1))
                    : '',
                ]
              : []),
            summary.nilaiAkhir !== null ? Number(summary.nilaiAkhir.toFixed(1)) : '',
            summary.tuntasKKTP === null
              ? 'Belum dinilai'
              : summary.tuntasKKTP
                ? 'Tuntas'
                : 'Perlu Bimbingan',
          ];

      return [
        absenNo,
        student.nis || '',
        student.nisn || '',
        student.nama,
        student.jenisKelamin,
        ...scoreCells,
        includeExistingScores ? catatanGuru || '' : '',
        ...summaryCells,
      ];
    },
  );

  const headerRowIndex = 4; // 0-indexed (Row 5 in Excel)
  const aoa: Array<Array<string | number>> = [
    [titleBanner],
    [infoBanner],
    [hintBanner],
    [],
    tableHeaders,
    ...dataAoa,
  ];

  const wsMain = XLSX.utils.aoa_to_sheet(aoa);
  const lastColIdx = Math.max(tableHeaders.length - 1, 5);
  wsMain['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastColIdx } },
  ];

  wsMain['!cols'] = [
    { wch: 5 }, // No
    { wch: 13 }, // NIS
    { wch: 15 }, // NISN
    { wch: 32 }, // Nama Siswa
    { wch: 6 }, // L/P
    ...assessmentHeaders.map((h) => ({
      wch: Math.max(15, Math.min(28, h.header.length + 4)),
    })),
    { wch: 28 }, // Catatan Guru
    ...summaryHeaders.map((label) => ({
      wch: Math.max(16, label.length + 2),
    })),
  ];

  wsMain['!rows'] = [
    { hpt: 24 },
    { hpt: 18 },
    { hpt: 18 },
    { hpt: 10 },
    { hpt: 26 },
  ];

  if (rows.length > 0) {
    wsMain['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: headerRowIndex, c: 0 },
        e: { r: headerRowIndex + rows.length, c: tableHeaders.length - 1 },
      }),
    };
  }

  // Keep NIS & NISN strictly text so Excel doesn't drop leading zeros
  for (let i = 0; i < dataAoa.length; i += 1) {
    const excelRow = headerRowIndex + 1 + i;
    setCellAsText(wsMain, excelRow, 1);
    setCellAsText(wsMain, excelRow, 2);
  }

  // Sheet 2: Info & Panduan
  const guideAoa: Array<Array<string | number>> = [
    ['PANDUAN PENGISIAN & IMPOR NILAI EXCEL'],
    [],
    ['Sekolah', config.namaSekolah],
    ['Tahun Ajaran / Semester', `${config.tahunAjaran} / ${config.semester}`],
    ['Kelas', `${classroom.nama} (${classroom.fase})`],
    ['Mata Pelajaran', `${subject.nama} (${subject.kode})`],
    ['Guru Pengampu', teacherName],
    ['KKTP', subject.kktp],
    [
      'Bobot Penilaian',
      `Formatif ${subject.bobotFormatif}% · Sumatif LM ${subject.bobotSumatifLM}% · PTS/STS ${subject.bobotSumatifTengah ?? 0}% · SAS ${subject.bobotSumatifAkhir}%`,
    ],
    [],
    ['CARA MENGISI & MENGIMPOR KEMBALI:'],
    ['1.', 'Buka sheet "Input Nilai". Jangan ubah kolom NIS, NISN, atau Nama Siswa agar sistem otomatis mencocokkan siswa.'],
    ['2.', 'Isi nilai angka antara 0 sampai 100 pada kolom asesmen (TP / LM / PTS / SAS). Desimal boleh memakai titik (85.5) atau koma (85,5).'],
    ['3.', 'Sel yang dikosongkan pada file Excel secara bawaan tidak akan menghapus nilai yang sudah tersimpan di aplikasi.'],
    ['4.', 'Kolom bertanda [Otomatis] hanya sebagai referensi hasil perhitungan dan akan dihitung ulang otomatis di aplikasi.'],
    ['5.', 'Simpan file Excel (.xlsx), lalu klik tombol "Impor Excel" di menu Input Nilai untuk mengunggah kembali.'],
    [],
    ['DAFTAR KOLOM ASESMEN DI KELAS INI:'],
    ['No', 'Nama Kolom di Excel', 'Jenis Asesmen', 'Deskripsi TP / Materi', 'Tanggal'],
    ...assessmentHeaders.map(({ col, header }, idx) => [
      idx + 1,
      header,
      JENIS_SHORT_LABEL[col.jenis],
      col.deskripsiTp || '-',
      col.tanggal || '-',
    ]),
  ];

  const wsGuide = XLSX.utils.aoa_to_sheet(guideAoa);
  wsGuide['!cols'] = [
    { wch: 24 },
    { wch: 30 },
    { wch: 16 },
    { wch: 44 },
    { wch: 14 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, 'Input Nilai');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan & Info');

  const safeSubject = sanitizeSheetFilePart(subject.kode || subject.nama);
  const safeClass = sanitizeSheetFilePart(classroom.nama);
  const fileName = isTemplate
    ? `Template_Nilai_${safeSubject}_${safeClass}.xlsx`
    : `Nilai_${safeSubject}_${safeClass}.xlsx`;

  XLSX.writeFile(wb, fileName);
}

function cleanGrid(rawRows: unknown[][]): string[][] {
  return rawRows
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((cell) => cell !== ''));
}

function normalizeHeaderToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\[[^\]]*]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function compactToken(raw: string): string {
  return normalizeHeaderToken(raw).replace(/\s+/g, '');
}

function isSummaryOrIdentityHeader(rawHeader: string): boolean {
  const lower = rawHeader.toLowerCase();
  if (lower.includes('[otomatis]') || lower.includes('(otomatis)')) return true;
  const norm = normalizeHeaderToken(rawHeader);
  const exactIgnore = new Set([
    'no',
    'no absen',
    'absen',
    'nis',
    'nisn',
    'nipd',
    'nama',
    'nama siswa',
    'nama lengkap',
    'peserta didik',
    'siswa',
    'l p',
    'lp',
    'jk',
    'jenis kelamin',
    'kelamin',
    'catatan',
    'catatan guru',
    'rata f',
    'rata formatif',
    'rata sumatif',
    'rata sumatif lm',
    'rata pts sts',
    'rata pts',
    'sumatif akhir',
    'nilai murni',
    'murni',
    'nilai katrol',
    'katrol',
    'nilai akhir',
    'akhir',
    'status kktp',
    'kktp',
    'deskripsi',
    'deskripsi capaian',
    'deskripsi capaian kompetensi',
  ]);
  if (exactIgnore.has(norm)) return true;
  if (
    norm.startsWith('rata ') ||
    norm.startsWith('nilai murni') ||
    norm.startsWith('nilai katrol') ||
    norm.startsWith('nilai akhir') ||
    norm.startsWith('status kktp') ||
    norm.startsWith('deskripsi capaian')
  ) {
    return true;
  }
  return false;
}

function isFooterSummaryRow(
  row: string[],
  mapping: GradeSheetColumnMapping,
): boolean {
  const namaVal =
    mapping.namaCol !== null ? (row[mapping.namaCol] ?? '').trim().toLowerCase() : '';
  const nisVal =
    mapping.nisCol !== null ? (row[mapping.nisCol] ?? '').trim() : '';
  const nisnVal =
    mapping.nisnCol !== null ? (row[mapping.nisnCol] ?? '').trim() : '';
  if (!nisVal && !nisnVal && namaVal) {
    if (
      /^(rata-?rata|rata|jumlah|total|nilai tertinggi|nilai terendah|maksimum|minimum|kktp)/.test(
        namaVal,
      )
    ) {
      return true;
    }
  }
  return false;
}

function detectHeaderRowIndex(
  paddedGrid: string[][],
  orderedCols: AssessmentColumn[],
): { headerRowIdx: number; hasHeaderRow: boolean } {
  const assessmentTokens = orderedCols.map((c) => compactToken(c.nama));
  const scanLimit = Math.min(paddedGrid.length, 25);

  let bestIdx = 0;
  let bestScore = -1;

  for (let r = 0; r < scanLimit; r += 1) {
    const row = paddedGrid[r];
    const nonEmptyCount = row.filter((cell) => cell !== '').length;
    if (nonEmptyCount < 2 && paddedGrid.length > 1) continue;

    let score = 0;
    for (const cell of row) {
      const norm = normalizeHeaderToken(cell);
      const comp = compactToken(cell);
      if (!norm) continue;
      if (norm === 'nis' || norm === 'nisn' || norm === 'nipd') score += 4;
      if (
        norm === 'nama' ||
        norm === 'nama siswa' ||
        norm === 'nama lengkap' ||
        norm === 'peserta didik'
      ) {
        score += 5;
      }
      if (norm === 'no' || norm === 'no absen' || norm === 'absen') score += 2;
      if (norm === 'l p' || norm === 'jk' || norm === 'jenis kelamin') score += 2;
      if (
        comp &&
        assessmentTokens.some(
          (tok) => tok && (comp === tok || comp.startsWith(tok)),
        )
      ) {
        score += 3;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }

  if (bestScore >= 4 && bestIdx < paddedGrid.length - 1) {
    return { headerRowIdx: bestIdx, hasHeaderRow: true };
  }

  // Fallback check on row 0
  const row0 = paddedGrid[0];
  const hasAnyKeyword = row0.some((cell) => {
    const norm = normalizeHeaderToken(cell);
    return (
      norm.includes('nama') ||
      norm.includes('nis') ||
      norm.includes('siswa') ||
      norm === 'no' ||
      orderedCols.some((c) => compactToken(c.nama) === compactToken(cell))
    );
  });

  if (hasAnyKeyword && paddedGrid.length > 1) {
    return { headerRowIdx: 0, hasHeaderRow: true };
  }

  return { headerRowIdx: 0, hasHeaderRow: false };
}

export function analyzeGradeGrid(
  grid: string[][],
  orderedCols: AssessmentColumn[],
  sheetName = 'Sheet1',
): ParsedGradeSheetResult {
  const emptyMapping: GradeSheetColumnMapping = {
    absenCol: null,
    nisCol: null,
    nisnCol: null,
    namaCol: null,
    catatanCol: null,
    assessmentCols: Object.fromEntries(orderedCols.map((c) => [c.id, null])),
  };

  if (grid.length === 0) {
    return {
      sheetName,
      headers: [],
      dataRows: [],
      hasHeaderRow: false,
      headerRowIndex: 0,
      mapping: emptyMapping,
    };
  }

  const maxCols = Math.max(...grid.map((r) => r.length));
  const padded = grid.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });

  const { headerRowIdx, hasHeaderRow } = detectHeaderRowIndex(padded, orderedCols);
  const rawHeaderRow = padded[headerRowIdx];
  const headers = hasHeaderRow
    ? rawHeaderRow.map((h, i) => h || `Kolom ${i + 1}`)
    : Array.from({ length: maxCols }, (_, i) => `Kolom ${i + 1}`);
  const rawDataRows = hasHeaderRow ? padded.slice(headerRowIdx + 1) : padded;

  const mapping: GradeSheetColumnMapping = {
    absenCol: null,
    nisCol: null,
    nisnCol: null,
    namaCol: null,
    catatanCol: null,
    assessmentCols: Object.fromEntries(orderedCols.map((c) => [c.id, null])),
  };

  if (hasHeaderRow) {
    headers.forEach((rawH, idx) => {
      const norm = normalizeHeaderToken(rawH);
      if (!norm) return;

      if (mapping.nisnCol === null && norm.includes('nisn')) {
        mapping.nisnCol = idx;
      } else if (
        mapping.nisCol === null &&
        (norm === 'nis' || norm === 'nipd' || norm === 'no induk')
      ) {
        mapping.nisCol = idx;
      } else if (
        mapping.absenCol === null &&
        (norm === 'no' ||
          norm === 'no absen' ||
          norm === 'absen' ||
          norm === 'no urut' ||
          norm === 'urut')
      ) {
        mapping.absenCol = idx;
      } else if (
        mapping.namaCol === null &&
        (norm === 'nama siswa' ||
          norm === 'nama lengkap' ||
          norm === 'nama' ||
          norm === 'peserta didik' ||
          norm === 'siswa')
      ) {
        mapping.namaCol = idx;
      } else if (
        mapping.catatanCol === null &&
        (norm === 'catatan guru' || norm === 'catatan' || norm === 'keterangan')
      ) {
        mapping.catatanCol = idx;
      }
    });

    // Map assessment columns in 3 passes: exact raw -> exact normalized -> fuzzy/alias
    const usedColIndices = new Set<number>(
      [
        mapping.absenCol,
        mapping.nisCol,
        mapping.nisnCol,
        mapping.namaCol,
        mapping.catatanCol,
      ].filter((v): v is number => v !== null),
    );

    const candidateIndices = headers
      .map((h, idx) => ({ h, idx }))
      .filter(({ h, idx }) => !usedColIndices.has(idx) && !isSummaryOrIdentityHeader(h));

    // Pass 1: exact lowercase match (including "[Formatif]" / "(Formatif)")
    for (const col of orderedCols) {
      if (mapping.assessmentCols[col.id] !== null) continue;
      const expectedBracket = `${col.nama.trim()} [${JENIS_SHORT_LABEL[col.jenis]}]`.toLowerCase();
      const expectedName = col.nama.trim().toLowerCase();

      const hit = candidateIndices.find(
        ({ h, idx }) =>
          !usedColIndices.has(idx) &&
          (h.trim().toLowerCase() === expectedBracket ||
            h.trim().toLowerCase() === expectedName),
      );
      if (hit) {
        mapping.assessmentCols[col.id] = hit.idx;
        usedColIndices.add(hit.idx);
      }
    }

    // Pass 2: normalized token match (ignores bracket/paren suffixes & spacing)
    for (const col of orderedCols) {
      if (mapping.assessmentCols[col.id] !== null) continue;
      const targetCompact = compactToken(col.nama);
      if (!targetCompact) continue;

      const hit = candidateIndices.find(
        ({ h, idx }) =>
          !usedColIndices.has(idx) && compactToken(h) === targetCompact,
      );
      if (hit) {
        mapping.assessmentCols[col.id] = hit.idx;
        usedColIndices.add(hit.idx);
      }
    }

    // Pass 3: common Indonesian school aliases (e.g. "PTS" / "UTS" -> sumatif_tengah, "SAS" / "UAS" -> sumatif_akhir, "TP 1" / "UH 1")
    const ptsCols = orderedCols.filter((c) => c.jenis === 'sumatif_tengah');
    const sasCols = orderedCols.filter((c) => c.jenis === 'sumatif_akhir');

    for (const col of orderedCols) {
      if (mapping.assessmentCols[col.id] !== null) continue;
      const targetCompact = compactToken(col.nama);

      const hit = candidateIndices.find(({ h, idx }) => {
        if (usedColIndices.has(idx)) return false;
        const comp = compactToken(h);
        if (!comp) return false;
        if (targetCompact && comp.startsWith(targetCompact)) return true;
        if (
          col.jenis === 'sumatif_tengah' &&
          ptsCols.length === 1 &&
          /^(pts|sts|uts|tengahsemester)/.test(comp)
        ) {
          return true;
        }
        if (
          col.jenis === 'sumatif_akhir' &&
          sasCols.length === 1 &&
          /^(sas|pas|uas|asas|sumatifakhir|akhirsemester)/.test(comp)
        ) {
          return true;
        }
        return false;
      });
      if (hit) {
        mapping.assessmentCols[col.id] = hit.idx;
        usedColIndices.add(hit.idx);
      }
    }
  } else {
    // Headerless pasted data fallback: if 1 column -> map to first assessment col; if multiple -> sequential or Name + scores
    if (maxCols === 1 && orderedCols[0]) {
      mapping.assessmentCols[orderedCols[0].id] = 0;
    } else if (maxCols >= 2) {
      const col0Numeric = rawDataRows.every((r) => !r[0] || /^\d+$/.test(r[0]));
      let startScoreIdx = 0;
      if (col0Numeric && maxCols >= 3) {
        mapping.absenCol = 0;
        mapping.namaCol = 1;
        startScoreIdx = 2;
      } else if (!col0Numeric) {
        mapping.namaCol = 0;
        startScoreIdx = 1;
      }
      orderedCols.forEach((col, i) => {
        const targetIdx = startScoreIdx + i;
        if (targetIdx < maxCols) {
          mapping.assessmentCols[col.id] = targetIdx;
        }
      });
    }
  }

  const dataRows = rawDataRows.filter((row) => !isFooterSummaryRow(row, mapping));

  return {
    sheetName,
    headers,
    dataRows,
    hasHeaderRow,
    headerRowIndex: headerRowIdx,
    mapping,
  };
}

export async function parseGradeSpreadsheetFile(
  file: File,
  orderedCols: AssessmentColumn[],
): Promise<ParsedGradeSheetResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', raw: false });

  if (wb.SheetNames.length === 0) {
    return analyzeGradeGrid([], orderedCols, 'Sheet1');
  }

  // Prefer "Input Nilai" or "Nilai" sheet if present, otherwise pick first non-guide sheet
  const preferredSheetName =
    wb.SheetNames.find((n) => n.trim().toLowerCase() === 'input nilai') ??
    wb.SheetNames.find((n) => n.trim().toLowerCase().includes('nilai')) ??
    wb.SheetNames.find((n) => !n.trim().toLowerCase().includes('panduan')) ??
    wb.SheetNames[0];

  const sheet = wb.Sheets[preferredSheetName];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const grid = cleanGrid(aoa);
  return analyzeGradeGrid(grid, orderedCols, preferredSheetName);
}

export function parseGradePastedText(
  rawText: string,
  orderedCols: AssessmentColumn[],
): ParsedGradeSheetResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');

  if (lines.length === 0) {
    return analyzeGradeGrid([], orderedCols, 'Tempel');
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
  return analyzeGradeGrid(grid, orderedCols, 'Tempel');
}

export interface ParsedScoreValue {
  value: number | null;
  empty: boolean;
  error?: string;
}

export function parseScoreCellValue(raw: string): ParsedScoreValue {
  const cleaned = raw.trim();
  if (cleaned === '' || cleaned === '-' || cleaned === '—') {
    return { value: null, empty: true };
  }
  const normalized = cleaned.replace(',', '.');
  const num = Number(normalized);
  if (Number.isNaN(num) || !Number.isFinite(num)) {
    return { value: null, empty: false, error: `Bukan angka (${cleaned})` };
  }
  if (num < 0 || num > 100) {
    return {
      value: null,
      empty: false,
      error: `Di luar 0–100 (${cleaned})`,
    };
  }
  return {
    value: Math.round(num * 10) / 10,
    empty: false,
  };
}

export function normalizeStudentNameKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[.,'`’"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripLeadingZeros(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const stripped = trimmed.replace(/^0+/, '');
  return stripped || trimmed;
}

export function exportLegerXLSX(params: {
  config: SchoolConfig;
  classroom: Classroom;
  subjects: Subject[];
  rows: Array<{
    no: number;
    nis: string;
    nisn: string;
    nama: string;
    jenisKelamin: string;
    subjectValues: Array<number | ''>;
    jumlahNilai: number | '';
    rataRata: number | '';
    tuntasText: string;
    peringkat: number | '';
  }>;
  scoreModeLabel: string;
  fileSuffix: string;
}): void {
  const { config, classroom, subjects, rows, scoreModeLabel, fileSuffix } = params;
  const headers = [
    'No',
    'NIS',
    'NISN',
    'Nama Siswa',
    'L/P',
    ...subjects.map((s) => `${s.nama} (${s.kode})`),
    'Jumlah Nilai',
    'Rata-Rata',
    'Mapel Tuntas',
    'Peringkat',
  ];

  const aoa: Array<Array<string | number>> = [
    [`LEGER NILAI KELAS ${classroom.nama} — ${scoreModeLabel.toUpperCase()}`],
    [
      `${config.namaSekolah} | Tahun Ajaran ${config.tahunAjaran} (${config.semester}) | Wali Kelas: ${classroom.waliKelas}`,
    ],
    [],
    headers,
    ...rows.map((r) => [
      r.no,
      r.nis,
      r.nisn,
      r.nama,
      r.jenisKelamin,
      ...r.subjectValues,
      r.jumlahNilai,
      r.rataRata,
      r.tuntasText,
      r.peringkat,
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const lastColIdx = Math.max(headers.length - 1, 5);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
  ];
  ws['!cols'] = [
    { wch: 5 },
    { wch: 13 },
    { wch: 15 },
    { wch: 30 },
    { wch: 6 },
    ...subjects.map((s) => ({ wch: Math.max(13, s.kode.length + 8) })),
    { wch: 13 },
    { wch: 11 },
    { wch: 13 },
    { wch: 10 },
  ];

  for (let i = 0; i < rows.length; i += 1) {
    setCellAsText(ws, 4 + i, 1);
    setCellAsText(ws, 4 + i, 2);
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Leger ${classroom.nama}`.slice(0, 31));
  XLSX.writeFile(
    wb,
    `Leger_Nilai_Kelas_${sanitizeSheetFilePart(classroom.nama)}_${fileSuffix}.xlsx`,
  );
}

