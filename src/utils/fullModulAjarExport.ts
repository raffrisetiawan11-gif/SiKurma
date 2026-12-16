import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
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
import type { GeneratedFullModulAjar } from './modulCurriculumData.ts';

function sanitizeFileSlug(text: string): string {
  return (
    text
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 42) || 'Modul_Ajar'
  );
}

function makeParagraphLines(
  text: string,
  options?: { bold?: boolean; size?: number; spacingAfter?: number },
): Paragraph[] {
  const lines = String(text || '-')
    .split(/\r?\n/)
    .map((l) => l.trimEnd());
  if (lines.length === 0) lines.push('-');
  return lines.map(
    (line, idx) =>
      new Paragraph({
        spacing: { after: idx === lines.length - 1 ? (options?.spacingAfter ?? 90) : 40 },
        children: [
          new TextRun({
            text: line || ' ',
            bold: options?.bold,
            size: options?.size ?? 21, // 10.5pt
            font: 'Calibri',
          }),
        ],
      }),
  );
}

function makeSectionBanner(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 240, after: 120 },
    shading: { type: ShadingType.CLEAR, fill: '1E3A8A' },
    children: [
      new TextRun({
        text: `  ${title}`,
        bold: true,
        color: 'FFFFFF',
        size: 24,
        font: 'Calibri',
      }),
    ],
  });
}

function makeSubHeading(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 160, after: 80 },
    children: [
      new TextRun({
        text: title,
        bold: true,
        color: '1E40AF',
        size: 22,
        font: 'Calibri',
      }),
    ],
  });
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

function makeKeyValueTable(rows: Array<[string, string]>): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: TABLE_BORDER,
    rows: rows.map(
      ([k, v]) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 32, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
              margins: { top: 80, bottom: 80, left: 110, right: 110 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: k, bold: true, size: 21, font: 'Calibri' }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 68, type: WidthType.PERCENTAGE },
              margins: { top: 80, bottom: 80, left: 110, right: 110 },
              children: makeParagraphLines(v || '-', { spacingAfter: 20 }),
            }),
          ],
        }),
    ),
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

export async function exportFullModulAjarDocx(
  modul: GeneratedFullModulAjar,
  config?: SchoolConfig,
): Promise<void> {
  const { identitas, informasiUmum, komponenInti, lampiran } = modul;
  const effectiveConfig: SchoolConfig = {
    ...buildFallbackSchoolConfig(identitas.sekolah),
    ...config,
    namaSekolah: config?.namaSekolah || identitas.sekolah,
  };
  const kopBlocks = await buildDocxKopSuratBlocks(effectiveConfig);

  const dplRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: ['Dimensi Profil Lulusan (DPL)', 'Indikator Perilaku yang Diamati'].map(
        (header, idx) =>
          new TableCell({
            width: { size: idx === 0 ? 32 : 68, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'EFF6FF' },
            margins: { top: 80, bottom: 80, left: 110, right: 110 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: header, bold: true, size: 21, font: 'Calibri' }),
                ],
              }),
            ],
          }),
      ),
    }),
    ...informasiUmum.dimensiProfilLulusan.map(
      (item) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 32, type: WidthType.PERCENTAGE },
              margins: { top: 70, bottom: 70, left: 110, right: 110 },
              children: makeParagraphLines(item.dimensi, { bold: true, spacingAfter: 20 }),
            }),
            new TableCell({
              width: { size: 68, type: WidthType.PERCENTAGE },
              margins: { top: 70, bottom: 70, left: 110, right: 110 },
              children: makeParagraphLines(item.indikator, { spacingAfter: 20 }),
            }),
          ],
        }),
    ),
  ];

  const rubrikRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        'Aspek DPL',
        'Skor 4 (Sangat Baik)',
        'Skor 3 (Baik)',
        'Skor 2 (Cukup)',
        'Skor 1 (Perlu Bimbingan)',
      ].map((col, idx) =>
        new TableCell({
          width: { size: idx === 0 ? 18 : 20.5, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'EFF6FF' },
          margins: { top: 70, bottom: 70, left: 80, right: 80 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: col, bold: true, size: 19, font: 'Calibri' })],
            }),
          ],
        }),
      ),
    }),
    ...lampiran.lampiran3Asesmen.asesmenFormatifRubrik.map(
      (row) =>
        new TableRow({
          children: [
            row.aspekDpl,
            row.skor4SangatBaik,
            row.skor3Baik,
            row.skor2Cukup,
            row.skor1PerluBimbingan,
          ].map((val, idx) =>
            new TableCell({
              width: { size: idx === 0 ? 18 : 20.5, type: WidthType.PERCENTAGE },
              margins: { top: 65, bottom: 65, left: 80, right: 80 },
              children: makeParagraphLines(val, {
                bold: idx === 0,
                size: 19,
                spacingAfter: 20,
              }),
            }),
          ),
        }),
    ),
  ];

  const glosariumRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: ['Istilah', 'Definisi / Pengertian'].map((col, idx) =>
        new TableCell({
          width: { size: idx === 0 ? 30 : 70, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          margins: { top: 70, bottom: 70, left: 100, right: 100 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: col, bold: true, size: 20, font: 'Calibri' })],
            }),
          ],
        }),
      ),
    }),
    ...lampiran.lampiran5GlosariumDaftarPustaka.glosarium.map(
      (item) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              margins: { top: 65, bottom: 65, left: 100, right: 100 },
              children: makeParagraphLines(item.istilah, { bold: true, size: 20, spacingAfter: 20 }),
            }),
            new TableCell({
              width: { size: 70, type: WidthType.PERCENTAGE },
              margins: { top: 65, bottom: 65, left: 100, right: 100 },
              children: makeParagraphLines(item.definisi, { size: 20, spacingAfter: 20 }),
            }),
          ],
        }),
    ),
  ];

  const children: Array<Paragraph | Table> = [
    ...kopBlocks,
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: 'MODUL AJAR KURIKULUM MERDEKA',
          bold: true,
          size: 26,
          font: 'Calibri',
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `${identitas.mapel} · ${identitas.kelasSem} · ${identitas.materi}`,
          size: 21,
          font: 'Calibri',
          color: '334155',
        }),
      ],
    }),

    // 1. INFORMASI UMUM
    makeSectionBanner('1. INFORMASI UMUM'),
    makeKeyValueTable([
      ['Satuan Pendidikan', identitas.sekolah],
      ['Nama Penyusun', `${identitas.namaGuru} (NIP. ${identitas.nipGuru || '-'})`],
      ['Mata Pelajaran', identitas.mapel],
      ['Fase / Kelas / Semester', identitas.kelasSem],
      ['Materi Pokok / Topik', identitas.materi],
      ['Alokasi Waktu', `${identitas.jmlPertemuan} Pertemuan (${identitas.jpPertemuan} per pertemuan)`],
      ['Model Pembelajaran', identitas.metode],
      [
        'Pendekatan',
        `Pembelajaran Mendalam (Deep Learning): Berkesadaran (Mindful), Bermakna (Meaningful), Menggembirakan (Joyful)${identitas.useSSK ? ` + Integrasi Sekolah Siaga Kependudukan (SSK: ${identitas.sskTema})` : ''}`,
      ],
    ]),
    makeSubHeading('A. Kompetensi Awal'),
    ...makeParagraphLines(informasiUmum.kompetensiAwal),
    makeSubHeading('B. Dimensi Profil Lulusan (DPL)'),
    ...(informasiUmum.dimensiProfilLulusan.length > 0
      ? [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: TABLE_BORDER,
            rows: dplRows,
          }),
        ]
      : makeParagraphLines(identitas.dplList.join(', ') || '-')),
    makeSubHeading('C. Sarana dan Prasarana'),
    ...makeParagraphLines(informasiUmum.saranaPrasarana),
    makeSubHeading('D. Target Peserta Didik & Strategi Diferensiasi'),
    ...makeParagraphLines(informasiUmum.targetPesertaDidik),

    // 2. KOMPONEN INTI
    makeSectionBanner('2. KOMPONEN INTI'),
    makeSubHeading('A. Tujuan Pembelajaran (TP)'),
    ...komponenInti.tujuanPembelajaran.flatMap((tp, idx) =>
      makeParagraphLines(`${idx + 1}. ${tp}`, { spacingAfter: 60 }),
    ),
    makeSubHeading('B. Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)'),
    ...komponenInti.kktp.flatMap((item, idx) =>
      makeParagraphLines(`${idx + 1}. ${item}`, { spacingAfter: 60 }),
    ),
    makeSubHeading('C. Pemahaman Bermakna'),
    ...makeParagraphLines(komponenInti.pemahamanBermakna),
    makeSubHeading('D. Pertanyaan Pemantik'),
    ...komponenInti.pertanyaanPemantik.flatMap((q, idx) =>
      makeParagraphLines(`${idx + 1}. ${q}`, { spacingAfter: 60 }),
    ),
    makeSubHeading(`E. Kegiatan Pembelajaran (${identitas.metode})`),
  ];

  for (const pt of komponenInti.pertemuan) {
    children.push(
      new Paragraph({
        spacing: { before: 140, after: 60 },
        children: [
          new TextRun({
            text: `Pertemuan Ke-${pt.pertemuanKe} (${pt.alokasiWaktu})`,
            bold: true,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      makeKeyValueTable([
        ['Pendahuluan', pt.pendahuluan],
        [`Kegiatan Inti\n(${identitas.metode})`, pt.kegiatanInti],
        ['Penutup', pt.penutup],
      ]),
    );
  }

  children.push(
    makeSubHeading('F. Refleksi Peserta Didik dan Pendidik'),
    makeKeyValueTable([
      ['Refleksi Peserta Didik', komponenInti.refleksiPesertaDidik],
      ['Refleksi Pendidik', komponenInti.refleksiPendidik],
    ]),

    // 3. LAMPIRAN LENGKAP
    makeSectionBanner('3. LAMPIRAN LENGKAP'),
    makeSubHeading('Lampiran 1: Bahan Bacaan Guru dan Peserta Didik'),
    ...makeParagraphLines(lampiran.lampiran1BahanBacaan),

    makeSubHeading(`Lampiran 2: Lembar Kerja Peserta Didik (LKPD) — ${lampiran.lampiran2Lkpd.judul}`),
    makeKeyValueTable([
      ['Identitas Siswa', 'Nama: .................................................   Kelas: .........   Kelompok: ......'],
      ['Tujuan LKPD', lampiran.lampiran2Lkpd.tujuan],
      ['Petunjuk Kerja', lampiran.lampiran2Lkpd.petunjuk],
    ]),
    new Paragraph({
      spacing: { before: 120, after: 60 },
      children: [
        new TextRun({
          text: `Daftar Soal / Tugas (${identitas.bentukSoal} — ${identitas.jmlSoal} Butir)`,
          bold: true,
          size: 21,
          font: 'Calibri',
        }),
      ],
    }),
    ...lampiran.lampiran2Lkpd.daftarSoal.flatMap((s) =>
      makeParagraphLines(`${s.nomor}. ${s.pertanyaan} [${s.levelKognitif}]`, { spacingAfter: 80 }),
    ),
    new Paragraph({
      spacing: { before: 120, after: 60 },
      children: [
        new TextRun({
          text: 'Kunci Jawaban / Pembahasan Singkat LKPD',
          bold: true,
          size: 21,
          font: 'Calibri',
        }),
      ],
    }),
    ...lampiran.lampiran2Lkpd.daftarSoal.flatMap((s) =>
      makeParagraphLines(`${s.nomor}. [${s.levelKognitif}] ${s.kunciJawaban}`, { spacingAfter: 60 }),
    ),

    makeSubHeading('Lampiran 3: Instrumen Asesmen & Rubrik Penilaian'),
    makeSubHeading('1) Asesmen Diagnostik (Awal)'),
    ...makeParagraphLines(lampiran.lampiran3Asesmen.asesmenDiagnostik),
    makeSubHeading('2) Asesmen Formatif (Rubrik Observasi DPL Skala 1–4)'),
    ...(lampiran.lampiran3Asesmen.asesmenFormatifRubrik.length > 0
      ? [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: TABLE_BORDER,
            rows: rubrikRows,
          }),
        ]
      : makeParagraphLines('-')),
    makeSubHeading('3) Asesmen Sumatif (Pedoman Penskoran & Rumus Konversi Nilai)'),
    ...makeParagraphLines(lampiran.lampiran3Asesmen.asesmenSumatifPenskoran),

    makeSubHeading('Lampiran 4: Pengayaan dan Remedial'),
    makeKeyValueTable([
      ['Program Pengayaan', lampiran.lampiran4PengayaanRemedial.pengayaan],
      ['Program Remedial', lampiran.lampiran4PengayaanRemedial.remedial],
    ]),

    makeSubHeading('Lampiran 5: Glosarium dan Daftar Pustaka'),
    ...(lampiran.lampiran5GlosariumDaftarPustaka.glosarium.length > 0
      ? [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: TABLE_BORDER,
            rows: glosariumRows,
          }),
        ]
      : makeParagraphLines('-')),
    new Paragraph({
      spacing: { before: 120, after: 60 },
      children: [
        new TextRun({ text: 'Daftar Pustaka', bold: true, size: 21, font: 'Calibri' }),
      ],
    }),
    ...lampiran.lampiran5GlosariumDaftarPustaka.daftarPustaka.flatMap((dp, idx) =>
      makeParagraphLines(`${idx + 1}. ${dp}`, { spacingAfter: 50 }),
    ),

    // 4. BLOK PENGESAHAN / TANDA TANGAN SEJAJAR KIRI-KANAN
    new Paragraph({ spacing: { before: 320, after: 80 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDER,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              margins: { top: 60, bottom: 60, left: 60, right: 60 },
              children: [
                new Paragraph({
                  children: [new TextRun({ text: 'Mengetahui,', size: 21, font: 'Calibri' })],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Kepala ${identitas.sekolah}`,
                      size: 21,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({ spacing: { after: 540 }, children: [] }),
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
                      size: 21,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              margins: { top: 60, bottom: 60, left: 60, right: 60 },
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
                  children: [
                    new TextRun({ text: 'Guru Mata Pelajaran', size: 21, font: 'Calibri' }),
                  ],
                }),
                new Paragraph({ spacing: { after: 540 }, children: [] }),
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
                      size: 21,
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

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
            size: { width: 11906, height: 16838 }, // A4
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Modul_Ajar_${sanitizeFileSlug(identitas.mapel)}_${sanitizeFileSlug(identitas.materi)}.docx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportFullModulAjarPDF(
  modul: GeneratedFullModulAjar,
  config?: SchoolConfig,
): void {
  const { identitas, informasiUmum, komponenInti, lampiran } = modul;
  const effectiveConfig: SchoolConfig = {
    ...buildFallbackSchoolConfig(identitas.sekolah),
    ...config,
    namaSekolah: config?.namaSekolah || identitas.sekolah,
  };
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const getLastY = (): number =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 30;

  // Kop / Header Resmi
  let headerY = drawKopSuratPdf(doc, effectiveConfig, {
    marginX,
    topY: 8,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('MODUL AJAR KURIKULUM MERDEKA (FASE D)', pageWidth / 2, headerY, { align: 'center' });
  headerY += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`${identitas.mapel} · ${identitas.kelasSem}`, pageWidth / 2, headerY, { align: 'center' });
  headerY += 4;

  // 1. INFORMASI UMUM
  autoTable(doc, {
    startY: headerY,
    head: [['1. INFORMASI UMUM', 'KETERANGAN']],
    body: [
      ['Satuan Pendidikan', identitas.sekolah],
      ['Nama Penyusun', `${identitas.namaGuru} (NIP. ${identitas.nipGuru || '-'})`],
      ['Mata Pelajaran', identitas.mapel],
      ['Fase / Kelas / Semester', identitas.kelasSem],
      ['Materi Pokok / Topik', identitas.materi],
      ['Alokasi Waktu', `${identitas.jmlPertemuan} Pertemuan (${identitas.jpPertemuan})`],
      ['Model Pembelajaran', identitas.metode],
      [
        'Pendekatan',
        `Pembelajaran Mendalam (Mindful, Meaningful, Joyful)${identitas.useSSK ? ` + Integrasi SSK (${identitas.sskTema})` : ''}`,
      ],
      ['Kompetensi Awal', informasiUmum.kompetensiAwal || '-'],
      [
        'Dimensi Profil Lulusan (DPL)',
        informasiUmum.dimensiProfilLulusan.map((d) => `• ${d.dimensi}: ${d.indikator}`).join('\n') ||
          identitas.dplList.join(', '),
      ],
      ['Sarana & Prasarana', informasiUmum.saranaPrasarana || '-'],
      ['Target Siswa & Diferensiasi', informasiUmum.targetPesertaDidik || '-'],
    ],
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' }, 1: { cellWidth: contentWidth - 50 } },
  });

  // 2. KOMPONEN INTI
  autoTable(doc, {
    startY: getLastY() + 5,
    head: [['2. KOMPONEN INTI', 'URAIAN']],
    body: [
      [
        'Tujuan Pembelajaran (TP)',
        komponenInti.tujuanPembelajaran.map((t, i) => `${i + 1}. ${t}`).join('\n') || '-',
      ],
      ['KKTP', komponenInti.kktp.map((k, i) => `${i + 1}. ${k}`).join('\n') || '-'],
      ['Pemahaman Bermakna', komponenInti.pemahamanBermakna || '-'],
      [
        'Pertanyaan Pemantik',
        komponenInti.pertanyaanPemantik.map((q, i) => `${i + 1}. ${q}`).join('\n') || '-',
      ],
      [
        'Refleksi Siswa & Guru',
        `Peserta Didik:\n${komponenInti.refleksiPesertaDidik || '-'}\n\nPendidik:\n${komponenInti.refleksiPendidik || '-'}`,
      ],
    ],
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' }, 1: { cellWidth: contentWidth - 50 } },
  });

  // Kegiatan per pertemuan
  autoTable(doc, {
    startY: getLastY() + 5,
    head: [[`KEGIATAN PEMBELAJARAN (${identitas.metode.toUpperCase()})`]],
    body: komponenInti.pertemuan.map((pt) => [
      `PERTEMUAN KE-${pt.pertemuanKe} (${pt.alokasiWaktu})\n\n` +
        `1. Pendahuluan:\n${pt.pendahuluan}\n\n` +
        `2. Kegiatan Inti (${identitas.metode}):\n${pt.kegiatanInti}\n\n` +
        `3. Penutup:\n${pt.penutup}`,
    ]),
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
  });

  // Lampiran 1 & 2
  autoTable(doc, {
    startY: getLastY() + 5,
    head: [['3. LAMPIRAN 1 & 2: BAHAN BACAAN & LKPD']],
    body: [
      [`LAMPIRAN 1 — BAHAN BACAAN GURU DAN PESERTA DIDIK\n${lampiran.lampiran1BahanBacaan || '-'}`],
      [
        `LAMPIRAN 2 — LKPD: ${lampiran.lampiran2Lkpd.judul}\n` +
          `Nama Siswa: ........................................... Kelas: ...... Kelompok: ......\n` +
          `Tujuan: ${lampiran.lampiran2Lkpd.tujuan}\n` +
          `Petunjuk: ${lampiran.lampiran2Lkpd.petunjuk}\n\n` +
          `Daftar Soal (${identitas.bentukSoal}):\n` +
          lampiran.lampiran2Lkpd.daftarSoal
            .map((s) => `${s.nomor}. ${s.pertanyaan} [${s.levelKognitif}]`)
            .join('\n\n') +
          `\n\nKunci Jawaban / Pembahasan Singkat:\n` +
          lampiran.lampiran2Lkpd.daftarSoal
            .map((s) => `${s.nomor}. [${s.levelKognitif}] ${s.kunciJawaban}`)
            .join('\n'),
      ],
    ],
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
  });

  // Lampiran 3 Rubrik
  if (lampiran.lampiran3Asesmen.asesmenFormatifRubrik.length > 0) {
    autoTable(doc, {
      startY: getLastY() + 5,
      head: [['LAMPIRAN 3 — RUBRIK FORMATIF DPL (1-4)', 'Skor 4', 'Skor 3', 'Skor 2', 'Skor 1']],
      body: lampiran.lampiran3Asesmen.asesmenFormatifRubrik.map((r) => [
        r.aspekDpl,
        r.skor4SangatBaik,
        r.skor3Baik,
        r.skor2Cukup,
        r.skor1PerluBimbingan,
      ]),
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.25,
        valign: 'top',
      },
      headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
    });
  }

  // Lampiran 3 Diagnostik/Sumatif + 4 + 5
  autoTable(doc, {
    startY: getLastY() + 5,
    head: [['LAMPIRAN 3 (LANJUTAN), 4 & 5', 'URAIAN']],
    body: [
      ['Asesmen Diagnostik', lampiran.lampiran3Asesmen.asesmenDiagnostik || '-'],
      ['Asesmen Sumatif & Rumus', lampiran.lampiran3Asesmen.asesmenSumatifPenskoran || '-'],
      ['Lampiran 4 — Pengayaan', lampiran.lampiran4PengayaanRemedial.pengayaan || '-'],
      ['Lampiran 4 — Remedial', lampiran.lampiran4PengayaanRemedial.remedial || '-'],
      [
        'Lampiran 5 — Glosarium',
        lampiran.lampiran5GlosariumDaftarPustaka.glosarium
          .map((g) => `• ${g.istilah}: ${g.definisi}`)
          .join('\n') || '-',
      ],
      [
        'Lampiran 5 — Daftar Pustaka',
        lampiran.lampiran5GlosariumDaftarPustaka.daftarPustaka
          .map((d, i) => `${i + 1}. ${d}`)
          .join('\n') || '-',
      ],
    ],
    margin: { left: marginX, right: marginX, bottom: 16 },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 46, fontStyle: 'bold' }, 1: { cellWidth: contentWidth - 46 } },
  });

  // 4. Blok Tanda Tangan Sejajar Kiri-Kanan
  let sigY = getLastY() + 10;
  if (sigY + 38 > pageHeight - 12) {
    doc.addPage();
    sigY = 22;
  }

  const leftX = marginX + 6;
  const rightX = pageWidth - marginX - 68;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', leftX, sigY);
  doc.text(`Kepala ${identitas.sekolah}`, leftX, sigY + 4.5);
  doc.text(identitas.tglBuat || '[Tempat, Tanggal Pengesahan]', rightX, sigY);
  doc.text('Guru Mata Pelajaran', rightX, sigY + 4.5);

  const nameY = sigY + 23;
  doc.setFont('helvetica', 'bold');
  const kepsekText = identitas.namaKepsek || '[Nama Kepala Sekolah]';
  const guruText = identitas.namaGuru || '[Nama Guru Mapel]';
  doc.text(kepsekText, leftX, nameY);
  doc.text(guruText, rightX, nameY);
  doc.setLineWidth(0.3);
  doc.line(leftX, nameY + 0.8, leftX + doc.getTextWidth(kepsekText), nameY + 0.8);
  doc.line(rightX, nameY + 0.8, rightX + doc.getTextWidth(guruText), nameY + 0.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`NIP. ${identitas.nipKepsek || '-'}`, leftX, nameY + 5);
  doc.text(`NIP. ${identitas.nipGuru || '-'}`, rightX, nameY + 5);

  doc.save(
    `Modul_Ajar_${sanitizeFileSlug(identitas.mapel)}_${sanitizeFileSlug(identitas.materi)}.pdf`,
  );
}

export function exportPromptPdf(promptText: string, mapel: string, kelasSem: string): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  let y = 18;

  const title = `Prompt Modul Ajar - ${mapel || 'Modul_Ajar'}${kelasSem ? ` (${kelasSem})` : ''}`;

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
    'Siap disalin & ditempelkan ke Gemini / ChatGPT untuk menghasilkan Modul Ajar (.docx & .pdf)',
    marginX,
    y,
  );
  y += 3.5;

  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.8);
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

  doc.save(`Prompt_Modul_Ajar_${sanitizeFileSlug(mapel || 'SMP')}.pdf`);
}
