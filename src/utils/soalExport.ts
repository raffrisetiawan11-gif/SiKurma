import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { SchoolConfig } from '../types/curriculum.ts';
import { buildDocxKopSuratBlocks, drawKopSuratPdf } from './kopSuratHelper.ts';
import type {
  GeneratedExamPackage,
  GeneratedQuestionItem,
  KisiKisiRow,
} from './soalCurriculumData.ts';

export type ExamExportMode = 'complete' | 'student' | 'teacher';

export interface KartuSoalItem {
  nomor: number;
  materi: string;
  tp: string;
  indikatorSoal: string;
  bentuk: string;
  levelKognitif: string;
  tingkatKesukaran: string;
  stimulus?: string;
  pertanyaan: string;
  pilihanGanda?: string[];
  kunciJawaban: string;
  pembahasan: string;
  skorMaksimal: number;
}

export function buildKartuSoalList(pkg: GeneratedExamPackage): KartuSoalItem[] {
  const kisiMap = new Map<number, KisiKisiRow>();
  for (const row of pkg.kisiKisi) {
    kisiMap.set(Number(row.nomorSoal), row);
  }
  return pkg.daftarSoal.map((s: GeneratedQuestionItem, idx: number) => {
    const k = kisiMap.get(Number(s.nomor)) ?? pkg.kisiKisi[idx];
    return {
      nomor: s.nomor,
      materi: k?.materi || pkg.identitas.materiList.join('; ') || '-',
      tp: k?.tp || '-',
      indikatorSoal: k?.indikatorSoal || '-',
      bentuk: s.bentuk || k?.bentukSoal || '-',
      levelKognitif: s.levelKognitif || k?.levelKognitif || '-',
      tingkatKesukaran: s.tingkatKesukaran || k?.tingkatKesukaran || '-',
      stimulus: s.stimulus,
      pertanyaan: s.pertanyaan,
      pilihanGanda: s.pilihanGanda,
      kunciJawaban: s.kunciJawaban,
      pembahasan: s.pembahasan,
      skorMaksimal: s.skorMaksimal,
    };
  });
}

function sanitizeFileSlug(text: string): string {
  return (
    text
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 40) || 'Paket_Soal'
  );
}

const TABLE_BORDER = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
} as const;

const NO_BORDER = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
} as const;

function makeParagraphLines(
  text: string,
  options?: { bold?: boolean; italic?: boolean; size?: number; spacingAfter?: number },
): Paragraph[] {
  const lines = String(text || '-')
    .split(/\r?\n/)
    .map((l) => l.trimEnd());
  if (lines.length === 0) lines.push('-');
  return lines.map(
    (line, idx) =>
      new Paragraph({
        spacing: { after: idx === lines.length - 1 ? (options?.spacingAfter ?? 80) : 35 },
        children: [
          new TextRun({
            text: line || ' ',
            bold: options?.bold,
            italics: options?.italic,
            size: options?.size ?? 21,
            font: 'Calibri',
          }),
        ],
      }),
  );
}

function makeSectionBanner(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 160, after: 110 },
    shading: { type: ShadingType.CLEAR, fill: '0F766E' },
    children: [
      new TextRun({
        text: `  ${title}`,
        bold: true,
        color: 'FFFFFF',
        size: 23,
        font: 'Calibri',
      }),
    ],
  });
}

function makeTableHeaderRow(headers: string[], widthsPercent: number[]): TableRow {
  return new TableRow({
    tableHeader: true,
    children: headers.map(
      (h, idx) =>
        new TableCell({
          width: { size: widthsPercent[idx], type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'ECFEFF' },
          margins: { top: 75, bottom: 75, left: 95, right: 95 },
          children: [
            new Paragraph({
              children: [
                new TextRun({ text: h, bold: true, size: 19, font: 'Calibri', color: '0F172A' }),
              ],
            }),
          ],
        }),
    ),
  });
}

function makeTextCell(
  text: string,
  widthPercent: number,
  bold = false,
  shadingFill?: string,
): TableCell {
  return new TableCell({
    width: { size: widthPercent, type: WidthType.PERCENTAGE },
    ...(shadingFill ? { shading: { type: ShadingType.CLEAR, fill: shadingFill } } : {}),
    margins: { top: 65, bottom: 65, left: 95, right: 95 },
    children: makeParagraphLines(text, { bold, size: 19, spacingAfter: 20 }),
  });
}

function buildFallbackSchoolConfig(namaSekolah: string): SchoolConfig {
  return {
    namaSekolah: namaSekolah || 'Satuan Pendidikan',
    npsn: '',
    tahunAjaran: '',
    semester: 'Ganjil',
    faseDefault: 'Fase D',
    kepalaSekolah: '',
    wakaKurikulum: '',
  };
}

function resolveExportMode(options?: {
  studentOnly?: boolean;
  exportMode?: ExamExportMode;
}): ExamExportMode {
  if (options?.exportMode) return options.exportMode;
  return options?.studentOnly ? 'student' : 'complete';
}

export async function exportExamPackageDocx(
  pkg: GeneratedExamPackage,
  options?: { studentOnly?: boolean; exportMode?: ExamExportMode; config?: SchoolConfig },
): Promise<void> {
  const mode = resolveExportMode(options);
  const includeStudentSheet = mode === 'complete' || mode === 'student';
  const includeTeacherPack = mode === 'complete' || mode === 'teacher';

  const { identitas, judulUjian, petunjukUmum, kisiKisi, daftarSoal, rubrikPenilaian } = pkg;
  const kartuList = buildKartuSoalList(pkg);
  const effectiveConfig: SchoolConfig = {
    ...buildFallbackSchoolConfig(identitas.sekolah),
    ...options?.config,
    namaSekolah: options?.config?.namaSekolah || identitas.sekolah,
  };
  const kopBlocks = await buildDocxKopSuratBlocks(effectiveConfig);

  const docChildren: Array<Paragraph | Table> = [];

  // =========================================================================
  // LEMBAR 1: LEMBAR SOAL SISWA (Bersih siap print & dibagikan ke siswa)
  // =========================================================================
  if (includeStudentSheet) {
    docChildren.push(
      ...kopBlocks,
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 50 },
        children: [
          new TextRun({
            text: (judulUjian || `${identitas.peruntukan} — ${identitas.mapel}`).toUpperCase(),
            bold: true,
            size: 24,
            font: 'Calibri',
            color: '0F172A',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: `Tahun Ajaran ${identitas.tahunAjaran}  ·  ${identitas.kelasSem}  ·  Alokasi Waktu: ${identitas.alokasiWaktu}`,
            size: 20,
            font: 'Calibri',
            color: '475569',
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDER,
        rows: [
          [
            ['Mata Pelajaran', identitas.mapel],
            ['Alokasi Waktu', identitas.alokasiWaktu],
          ],
          [
            ['Kelas / Semester', identitas.kelasSem],
            ['Hari / Tanggal', '................................................'],
          ],
          [
            ['Nama Siswa', '.....................................................'],
            ['No. Absen / Kelas', '............ / ........................'],
          ],
        ].map(
          ([leftPair, rightPair]) =>
            new TableRow({
              children: [
                makeTextCell(`${leftPair[0]}: ${leftPair[1]}`, 50, false),
                makeTextCell(`${rightPair[0]}: ${rightPair[1]}`, 50, false),
              ],
            }),
        ),
      }),
      new Paragraph({
        spacing: { before: 120, after: 50 },
        children: [
          new TextRun({ text: 'Petunjuk Umum Pengerjaan:', bold: true, size: 21, font: 'Calibri' }),
        ],
      }),
      ...petunjukUmum.map(
        (p, idx) =>
          new Paragraph({
            spacing: { after: 35 },
            children: [new TextRun({ text: `${idx + 1}. ${p}`, size: 20, font: 'Calibri' })],
          }),
      ),
      makeSectionBanner(`NASKAH SOAL (${daftarSoal.length} BUTIR SOAL)`),
    );

    for (const s of daftarSoal) {
      if (s.stimulus && s.stimulus.trim()) {
        docChildren.push(
          new Paragraph({
            spacing: { before: 110, after: 50 },
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            children: [
              new TextRun({
                text: `Perhatikan stimulus untuk soal nomor ${s.nomor}: `,
                bold: true,
                size: 20,
                font: 'Calibri',
              }),
              new TextRun({
                text: s.stimulus.trim(),
                italics: true,
                size: 20,
                font: 'Calibri',
              }),
            ],
          }),
        );
      }

      docChildren.push(
        ...makeParagraphLines(`${s.nomor}. ${s.pertanyaan}`, {
          bold: false,
          size: 21,
          spacingAfter: Array.isArray(s.pilihanGanda) && s.pilihanGanda.length > 0 ? 40 : 105,
        }),
      );

      if (Array.isArray(s.pilihanGanda) && s.pilihanGanda.length > 0) {
        for (const opt of s.pilihanGanda) {
          docChildren.push(
            new Paragraph({
              indent: { left: 360 },
              spacing: { after: 30 },
              children: [new TextRun({ text: opt, size: 20, font: 'Calibri' })],
            }),
          );
        }
        docChildren.push(new Paragraph({ spacing: { after: 70 }, children: [] }));
      }
    }
  }

  // =========================================================================
  // LEMBARAN PERANGKAT GURU: Kisi-Kisi, Kartu Soal, Kunci & Rubrik
  // =========================================================================
  if (includeTeacherPack) {
    if (includeStudentSheet) {
      docChildren.push(new Paragraph({ children: [new PageBreak()] }));
    } else {
      const teacherKopBlocks = await buildDocxKopSuratBlocks(effectiveConfig);
      docChildren.push(
        ...teacherKopBlocks,
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 50 },
          children: [
            new TextRun({
              text: `PERANGKAT PENILAIAN GURU — ${(judulUjian || `${identitas.peruntukan} — ${identitas.mapel}`).toUpperCase()}`,
              bold: true,
              size: 23,
              font: 'Calibri',
              color: '0F766E',
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 140 },
          children: [
            new TextRun({
              text: `${identitas.mapel}  ·  ${identitas.kelasSem}  ·  Tahun Ajaran ${identitas.tahunAjaran}  ·  Penyusun: ${identitas.namaGuru}`,
              size: 19,
              font: 'Calibri',
              color: '475569',
            }),
          ],
        }),
      );
    }

    // 1. KISI-KISI PENULISAN SOAL
    docChildren.push(makeSectionBanner('KISI-KISI PENULISAN SOAL'));
    docChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDER,
        rows: [
          makeTableHeaderRow(
            ['No', 'Materi / Bab', 'Tujuan Pembelajaran', 'Indikator Soal', 'Bentuk', 'Level', 'Kesukaran'],
            [6, 17, 22, 26, 12, 8, 9],
          ),
          ...kisiKisi.map(
            (k) =>
              new TableRow({
                children: [
                  makeTextCell(String(k.nomorSoal), 6, true),
                  makeTextCell(k.materi, 17),
                  makeTextCell(k.tp, 22),
                  makeTextCell(k.indikatorSoal, 26),
                  makeTextCell(k.bentukSoal, 12),
                  makeTextCell(k.levelKognitif, 8),
                  makeTextCell(k.tingkatKesukaran, 9),
                ],
              }),
          ),
        ],
      }),
    );

    // 2. KARTU SOAL (Halaman Terpisah)
    docChildren.push(new Paragraph({ children: [new PageBreak()] }));
    docChildren.push(makeSectionBanner(`KARTU SOAL (${kartuList.length} BUTIR SOAL)`));

    for (const kartu of kartuList) {
      const opsiLines =
        Array.isArray(kartu.pilihanGanda) && kartu.pilihanGanda.length > 0
          ? `\n${kartu.pilihanGanda.join('\n')}`
          : '';
      const rumusanLengkap = `${kartu.stimulus ? `[Stimulus] ${kartu.stimulus}\n\n` : ''}${kartu.nomor}. ${kartu.pertanyaan}${opsiLines}`;

      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: TABLE_BORDER,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  columnSpan: 2,
                  shading: { type: ShadingType.CLEAR, fill: 'ECFEFF' },
                  margins: { top: 65, bottom: 65, left: 95, right: 95 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `KARTU SOAL NOMOR ${kartu.nomor}  ·  ${identitas.peruntukan} (${identitas.mapel})`,
                          bold: true,
                          size: 20,
                          font: 'Calibri',
                          color: '0F172A',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              children: [
                makeTextCell(`Satuan Pendidikan: ${identitas.sekolah}\nKelas / Semester: ${identitas.kelasSem}`, 50, false),
                makeTextCell(`Bentuk Soal: ${kartu.bentuk}\nLevel / Kesukaran: ${kartu.levelKognitif} · ${kartu.tingkatKesukaran}`, 50, false),
              ],
            }),
            new TableRow({
              children: [
                makeTextCell('Materi / Pokok Bahasan', 30, true, 'F8FAFC'),
                makeTextCell(kartu.materi, 70),
              ],
            }),
            new TableRow({
              children: [
                makeTextCell('Tujuan Pembelajaran (TP)', 30, true, 'F8FAFC'),
                makeTextCell(kartu.tp, 70),
              ],
            }),
            new TableRow({
              children: [
                makeTextCell('Indikator Soal', 30, true, 'F8FAFC'),
                makeTextCell(kartu.indikatorSoal, 70),
              ],
            }),
            new TableRow({
              children: [
                makeTextCell('Rumusan Butir Soal', 30, true, 'F8FAFC'),
                makeTextCell(rumusanLengkap, 70),
              ],
            }),
            new TableRow({
              children: [
                makeTextCell(`Kunci Jawaban & Skor (Maks: ${kartu.skorMaksimal})`, 30, true, 'ECFDF5'),
                makeTextCell(`${kartu.kunciJawaban}${kartu.pembahasan ? `\nPembahasan: ${kartu.pembahasan}` : ''}`, 70, false),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 140 }, children: [] }),
      );
    }

    // 3. KUNCI JAWABAN, PEMBAHASAN & RUBRIK (Halaman Terpisah)
    docChildren.push(new Paragraph({ children: [new PageBreak()] }));
    docChildren.push(makeSectionBanner('KUNCI JAWABAN & PEMBAHASAN'));
    docChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDER,
        rows: [
          makeTableHeaderRow(
            ['No', 'Bentuk & Level', 'Kunci Jawaban', 'Pembahasan / Penyelesaian', 'Skor'],
            [7, 17, 22, 46, 8],
          ),
          ...daftarSoal.map(
            (s) =>
              new TableRow({
                children: [
                  makeTextCell(String(s.nomor), 7, true),
                  makeTextCell(`${s.bentuk}\n(${s.levelKognitif}, ${s.tingkatKesukaran})`, 17),
                  makeTextCell(s.kunciJawaban, 22, true),
                  makeTextCell(s.pembahasan, 46),
                  makeTextCell(String(s.skorMaksimal), 8, true),
                ],
              }),
          ),
        ],
      }),
    );

    docChildren.push(makeSectionBanner('RUBRIK PENILAIAN & PEDOMAN PENSKORAN'));
    if (rubrikPenilaian.pedomanPerBentuk.length > 0) {
      docChildren.push(
        new Paragraph({
          spacing: { before: 60, after: 60 },
          children: [
            new TextRun({
              text: '1. Pedoman Bobot Skor per Bentuk Soal',
              bold: true,
              size: 21,
              font: 'Calibri',
            }),
          ],
        }),
      );
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: TABLE_BORDER,
          rows: [
            makeTableHeaderRow(
              ['Bentuk Soal', 'Jumlah Butir', 'Skor / Butir', 'Total Skor', 'Keterangan'],
              [24, 13, 15, 13, 35],
            ),
            ...rubrikPenilaian.pedomanPerBentuk.map(
              (r) =>
                new TableRow({
                  children: [
                    makeTextCell(r.bentukSoal, 24, true),
                    makeTextCell(String(r.jumlahButir), 13),
                    makeTextCell(r.skorPerButir, 15),
                    makeTextCell(String(r.totalSkor), 13, true),
                    makeTextCell(r.keterangan, 35),
                  ],
                }),
            ),
          ],
        }),
      );
    }

    if (rubrikPenilaian.rubrikUraian.length > 0) {
      docChildren.push(
        new Paragraph({
          spacing: { before: 130, after: 60 },
          children: [
            new TextRun({
              text: '2. Rubrik Penskoran Analitik (Uraian / PG Kompleks / Isian)',
              bold: true,
              size: 21,
              font: 'Calibri',
            }),
          ],
        }),
      );
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: TABLE_BORDER,
          rows: [
            makeTableHeaderRow(
              ['Nomor / Kriteria', 'Skor Penuh', 'Skor Sebagian', 'Skor Minimum', 'Skor Maks'],
              [22, 26, 24, 19, 9],
            ),
            ...rubrikPenilaian.rubrikUraian.map(
              (r) =>
                new TableRow({
                  children: [
                    makeTextCell(r.nomorAtauKriteria, 22, true),
                    makeTextCell(r.skorPenuh, 26),
                    makeTextCell(r.skorSebagian, 24),
                    makeTextCell(r.skorMinim, 19),
                    makeTextCell(String(r.skorMaks), 9, true),
                  ],
                }),
            ),
          ],
        }),
      );
    }

    docChildren.push(
      new Paragraph({
        spacing: { before: 120, after: 50 },
        children: [
          new TextRun({
            text: `Total Skor Maksimal: ${rubrikPenilaian.totalSkorMaksimal}  |  Rumus Nilai Akhir: ${rubrikPenilaian.rumusNilaiAkhir}`,
            bold: true,
            size: 21,
            font: 'Calibri',
          }),
        ],
      }),
      ...makeParagraphLines(`Kriteria Ketuntasan & Tindak Lanjut: ${rubrikPenilaian.kriteriaKetuntasan}`, {
        size: 20,
        spacingAfter: 140,
      }),
    );

    // Blok Pengesahan
    docChildren.push(
      new Paragraph({ spacing: { before: 220 }, children: [] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDER,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({ children: [new TextRun({ text: 'Mengetahui,', size: 21, font: 'Calibri' })] }),
                  new Paragraph({
                    spacing: { after: 540 },
                    children: [new TextRun({ text: `Kepala ${identitas.sekolah}`, size: 21, font: 'Calibri' })],
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: identitas.namaKepsek || '[Nama Kepala Sekolah]',
                        bold: true,
                        underline: { type: UnderlineType.SINGLE },
                        size: 21,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: `NIP. ${identitas.nipKepsek || '-'}`,
                        size: 20,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: identitas.tglBuat || '[Tempat, Tanggal Pengesahan]',
                        size: 21,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { after: 540 },
                    children: [new TextRun({ text: 'Guru Mata Pelajaran', size: 21, font: 'Calibri' })],
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: identitas.namaGuru || '[Nama Guru Mapel]',
                        bold: true,
                        underline: { type: UnderlineType.SINGLE },
                        size: 21,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: `NIP. ${identitas.nipGuru || '-'}`,
                        size: 20,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 900, right: 900, bottom: 900, left: 900 },
          },
        },
        children: docChildren,
      },
    ],
  });

  const prefix =
    mode === 'student'
      ? 'Lembar_Soal_Siswa'
      : mode === 'teacher'
        ? 'Perangkat_Guru_Kisi_Kartu_Rubrik'
        : 'Paket_Soal_Lengkap';

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${prefix}_${sanitizeFileSlug(identitas.peruntukan)}_${sanitizeFileSlug(
    identitas.mapel,
  )}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportExamPackagePdf(
  pkg: GeneratedExamPackage,
  options?: { studentOnly?: boolean; exportMode?: ExamExportMode; config?: SchoolConfig },
): void {
  const mode = resolveExportMode(options);
  const includeStudentSheet = mode === 'complete' || mode === 'student';
  const includeTeacherPack = mode === 'complete' || mode === 'teacher';

  const { identitas, judulUjian, petunjukUmum, kisiKisi, daftarSoal, rubrikPenilaian } = pkg;
  const kartuList = buildKartuSoalList(pkg);
  const effectiveConfig: SchoolConfig = {
    ...buildFallbackSchoolConfig(identitas.sekolah),
    ...options?.config,
    namaSekolah: options?.config?.namaSekolah || identitas.sekolah,
  };

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let y = drawKopSuratPdf(doc, effectiveConfig, { marginX, topY: 8 });

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const drawWrapped = (text: string, opts?: { bold?: boolean; italic?: boolean; size?: number; indent?: number }) => {
    const size = opts?.size ?? 9.5;
    const indent = opts?.indent ?? 0;
    doc.setFont('helvetica', opts?.bold ? 'bold' : opts?.italic ? 'italic' : 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(text || '-', contentWidth - indent) as string[];
    const lh = size * 0.43;
    for (const line of lines) {
      ensureSpace(lh + 1);
      doc.text(line, marginX + indent, y);
      y += lh;
    }
  };

  const drawSectionBar = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(15, 118, 110);
    doc.rect(marginX, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text(title, marginX + 3, y + 4.8);
    y += 9.5;
    doc.setTextColor(15, 23, 42);
  };

  // =========================================================================
  // LEMBAR 1: LEMBAR SOAL SISWA
  // =========================================================================
  if (includeStudentSheet) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    const titleLines = doc.splitTextToSize(
      (judulUjian || `${identitas.peruntukan} — ${identitas.mapel}`).toUpperCase(),
      contentWidth,
    ) as string[];
    doc.text(titleLines, pageWidth / 2, y, { align: 'center' });
    y += titleLines.length * 4.8 + 1;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `TA ${identitas.tahunAjaran} · ${identitas.kelasSem} · Waktu: ${identitas.alokasiWaktu}`,
      pageWidth / 2,
      y,
      { align: 'center' },
    );
    y += 4.5;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: { fontSize: 8.3, cellPadding: 2, textColor: [30, 41, 59] },
      body: [
        [`Mata Pelajaran: ${identitas.mapel}`, `Alokasi Waktu: ${identitas.alokasiWaktu}`],
        [`Kelas / Sem: ${identitas.kelasSem}`, `Hari / Tanggal: .......................................`],
        [`Nama Siswa: ...........................................`, `No. Absen / Kelas: .......... / ..................`],
      ],
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 5;

    doc.setTextColor(15, 23, 42);
    drawWrapped('Petunjuk Umum Pengerjaan:', { bold: true, size: 9.5 });
    y += 1;
    petunjukUmum.forEach((p, idx) => drawWrapped(`${idx + 1}. ${p}`, { size: 8.8 }));
    y += 3;

    drawSectionBar(`NASKAH SOAL (${daftarSoal.length} BUTIR SOAL)`);

    for (const s of daftarSoal) {
      if (s.stimulus && s.stimulus.trim()) {
        drawWrapped(`Perhatikan stimulus untuk soal nomor ${s.nomor}: ${s.stimulus.trim()}`, {
          italic: true,
          size: 8.6,
        });
        y += 1;
      }
      drawWrapped(`${s.nomor}. ${s.pertanyaan}`, { size: 9.3 });
      if (Array.isArray(s.pilihanGanda) && s.pilihanGanda.length > 0) {
        for (const opt of s.pilihanGanda) {
          drawWrapped(opt, { size: 8.9, indent: 6 });
        }
      }
      y += 2.2;
    }
  }

  // =========================================================================
  // LEMBARAN PERANGKAT GURU: Kisi-Kisi, Kartu Soal, Kunci & Rubrik
  // =========================================================================
  if (includeTeacherPack) {
    if (includeStudentSheet) {
      doc.addPage();
      y = 16;
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 118, 110);
      const titleLines = doc.splitTextToSize(
        `PERANGKAT PENILAIAN GURU — ${(judulUjian || `${identitas.peruntukan} — ${identitas.mapel}`).toUpperCase()}`,
        contentWidth,
      ) as string[];
      doc.text(titleLines, pageWidth / 2, y, { align: 'center' });
      y += titleLines.length * 4.8 + 1;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${identitas.mapel} · ${identitas.kelasSem} · TA ${identitas.tahunAjaran} · Penyusun: ${identitas.namaGuru}`,
        pageWidth / 2,
        y,
        { align: 'center' },
      );
      y += 5;
    }

    // 1. KISI-KISI
    drawSectionBar('KISI-KISI PENULISAN SOAL');
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      headStyles: { fillColor: [236, 254, 255], textColor: [15, 23, 42], fontSize: 8 },
      styles: { fontSize: 7.6, cellPadding: 1.8, textColor: [30, 41, 59] },
      head: [['No', 'Materi', 'TP', 'Indikator Soal', 'Bentuk', 'Level', 'Kesukaran']],
      body: kisiKisi.map((k) => [
        String(k.nomorSoal),
        k.materi,
        k.tp,
        k.indikatorSoal,
        k.bentukSoal,
        k.levelKognitif,
        k.tingkatKesukaran,
      ]),
    });

    // 2. KARTU SOAL (Halaman Terpisah)
    doc.addPage();
    y = 16;
    drawSectionBar(`KARTU SOAL (${kartuList.length} BUTIR SOAL)`);

    for (const kartu of kartuList) {
      if (y > pageHeight - 62) {
        doc.addPage();
        y = 16;
      }
      const opsiText =
        Array.isArray(kartu.pilihanGanda) && kartu.pilihanGanda.length > 0
          ? `\n${kartu.pilihanGanda.join('\n')}`
          : '';
      const rumusan = `${kartu.stimulus ? `[Stimulus] ${kartu.stimulus}\n\n` : ''}${kartu.nomor}. ${kartu.pertanyaan}${opsiText}`;

      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        styles: { fontSize: 7.8, cellPadding: 1.8, textColor: [30, 41, 59], valign: 'top' },
        columnStyles: {
          0: { cellWidth: 42, fontStyle: 'bold', fillColor: [248, 250, 252] },
          1: { cellWidth: contentWidth - 42 },
        },
        body: [
          [
            {
              content: `KARTU SOAL NO. ${kartu.nomor} · ${identitas.peruntukan} (${identitas.mapel})`,
              colSpan: 2,
              styles: { fillColor: [236, 254, 255], fontStyle: 'bold', textColor: [15, 23, 42] },
            },
          ],
          [`Kelas / Bentuk`, `${identitas.kelasSem} · ${kartu.bentuk} · ${kartu.levelKognitif} (${kartu.tingkatKesukaran})`],
          [`Materi`, kartu.materi],
          [`Tujuan Pembelajaran`, kartu.tp],
          [`Indikator Soal`, kartu.indikatorSoal],
          [`Rumusan Soal`, rumusan],
          [
            `Kunci & Skor (${kartu.skorMaksimal})`,
            {
              content: `${kartu.kunciJawaban}${kartu.pembahasan ? `\nPembahasan: ${kartu.pembahasan}` : ''}`,
              styles: { fillColor: [236, 253, 245] },
            },
          ],
        ],
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 5;
    }

    // 3. KUNCI JAWABAN & RUBRIK (Halaman Terpisah)
    doc.addPage();
    y = 16;
    drawSectionBar('KUNCI JAWABAN & PEMBAHASAN');

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      headStyles: { fillColor: [236, 254, 255], textColor: [15, 23, 42], fontSize: 8 },
      styles: { fontSize: 7.8, cellPadding: 1.8, textColor: [30, 41, 59] },
      head: [['No', 'Bentuk & Level', 'Kunci Jawaban', 'Pembahasan', 'Skor']],
      body: daftarSoal.map((s) => [
        String(s.nomor),
        `${s.bentuk}\n(${s.levelKognitif})`,
        s.kunciJawaban,
        s.pembahasan,
        String(s.skorMaksimal),
      ]),
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 7;

    drawSectionBar('RUBRIK PENILAIAN & PEDOMAN PENSKORAN');

    if (rubrikPenilaian.pedomanPerBentuk.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        headStyles: { fillColor: [236, 254, 255], textColor: [15, 23, 42], fontSize: 8 },
        styles: { fontSize: 7.8, cellPadding: 1.8, textColor: [30, 41, 59] },
        head: [['Bentuk Soal', 'Jml Butir', 'Skor/Butir', 'Total Skor', 'Keterangan']],
        body: rubrikPenilaian.pedomanPerBentuk.map((r) => [
          r.bentukSoal,
          String(r.jumlahButir),
          r.skorPerButir,
          String(r.totalSkor),
          r.keterangan,
        ]),
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 5;
    }

    if (rubrikPenilaian.rubrikUraian.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        headStyles: { fillColor: [236, 254, 255], textColor: [15, 23, 42], fontSize: 8 },
        styles: { fontSize: 7.6, cellPadding: 1.8, textColor: [30, 41, 59] },
        head: [['Nomor / Kriteria', 'Skor Penuh', 'Skor Sebagian', 'Skor Minim', 'Maks']],
        body: rubrikPenilaian.rubrikUraian.map((r) => [
          r.nomorAtauKriteria,
          r.skorPenuh,
          r.skorSebagian,
          r.skorMinim,
          String(r.skorMaks),
        ]),
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 5;
    }

    doc.setTextColor(15, 23, 42);
    drawWrapped(
      `Total Skor Maksimal: ${rubrikPenilaian.totalSkorMaksimal} | Rumus Nilai Akhir: ${rubrikPenilaian.rumusNilaiAkhir}`,
      { bold: true, size: 9 },
    );
    drawWrapped(`Kriteria Ketuntasan: ${rubrikPenilaian.kriteriaKetuntasan}`, { size: 8.6 });
    y += 8;

    ensureSpace(34);
    const leftX = marginX + 4;
    const rightX = pageWidth / 2 + 12;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Mengetahui,', leftX, y);
    doc.text(`Kepala ${identitas.sekolah}`, leftX, y + 4.5);
    doc.text(identitas.tglBuat || '[Tempat, Tanggal Pengesahan]', rightX, y);
    doc.text('Guru Mata Pelajaran', rightX, y + 4.5);

    const nameY = y + 21;
    doc.setFont('helvetica', 'bold');
    const kepsekText = identitas.namaKepsek || '[Nama Kepala Sekolah]';
    const guruText = identitas.namaGuru || '[Nama Guru Mapel]';
    doc.text(kepsekText, leftX, nameY);
    doc.text(guruText, rightX, nameY);
    doc.setLineWidth(0.3);
    doc.line(leftX, nameY + 0.8, leftX + doc.getTextWidth(kepsekText), nameY + 0.8);
    doc.line(rightX, nameY + 0.8, rightX + doc.getTextWidth(guruText), nameY + 0.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.text(`NIP. ${identitas.nipKepsek || '-'}`, leftX, nameY + 5);
    doc.text(`NIP. ${identitas.nipGuru || '-'}`, rightX, nameY + 5);
  }

  const prefix =
    mode === 'student'
      ? 'Lembar_Soal_Siswa'
      : mode === 'teacher'
        ? 'Perangkat_Guru_Kisi_Kartu_Rubrik'
        : 'Paket_Soal_Lengkap';

  doc.save(`${prefix}_${sanitizeFileSlug(identitas.peruntukan)}_${sanitizeFileSlug(identitas.mapel)}.pdf`);
}

export function exportSoalPromptPdf(
  promptText: string,
  mapel: string,
  kelasSem: string,
  peruntukan: string,
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  let y = 18;

  const title = `Prompt Pembuatan Soal (${peruntukan}) - ${mapel}${kelasSem ? ` (${kelasSem})` : ''}`;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 118, 110);
  const titleLines = doc.splitTextToSize(title, contentWidth) as string[];
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 5.5 + 1;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Siap disalin & ditempelkan ke Gemini AI untuk menghasilkan Lembar Soal Siswa, Kisi-Kisi, Kartu Soal, Kunci Jawaban & Rubrik.',
    marginX,
    y,
  );
  y += 3.5;

  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.7);
  doc.setTextColor(30, 41, 59);

  const paragraphs = String(promptText || '').split(/\r?\n/);
  const lineHeight = 4.2;

  for (const para of paragraphs) {
    const wrapped = para ? (doc.splitTextToSize(para, contentWidth) as string[]) : [''];
    for (const line of wrapped) {
      if (y + lineHeight > pageHeight - 15) {
        doc.addPage();
        y = 16;
      }
      if (line) {
        doc.text(line, marginX, y);
      }
      y += lineHeight;
    }
  }

  doc.save(`Prompt_Soal_${sanitizeFileSlug(peruntukan)}_${sanitizeFileSlug(mapel)}.pdf`);
}
