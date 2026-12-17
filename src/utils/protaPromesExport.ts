import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  ProtaPromesPlan,
  SchoolConfig,
  SemesterWeekConfig,
} from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from './calculations.ts';
import { buildDocxKopSuratBlocks, drawKopSuratPdf } from './kopSuratHelper.ts';
import {
  computeSemesterWeekStats,
  getItemScheduledJp,
  getSemesterWeekColumns,
} from './protaPromesData.ts';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeSlug(raw: string): string {
  return (raw || 'Perangkat_Ajar')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export type ProtaPromesExportMode =
  | 'all'
  | 'pekan'
  | 'prota'
  | 'promes'
  | 'promes_ganjil'
  | 'promes_genap';

export function exportProtaPromesPdf(
  plan: Omit<ProtaPromesPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
  mode: ProtaPromesExportMode = 'all',
): void {
  const isLandscape =
    mode === 'all' ||
    mode === 'promes' ||
    mode === 'promes_ganjil' ||
    mode === 'promes_genap';
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  const drawIdentityHeader = (title: string, subtitle: string, startFreshPage: boolean) => {
    if (startFreshPage) doc.addPage();
    let y = drawKopSuratPdf(doc, config, {
      marginX,
      topY: 8,
      extraLine: `${plan.subjectNama} · Kelas ${plan.tingkat} (${plan.fase}) · Tahun Ajaran ${plan.tahunAjaran}`,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(title, pageWidth / 2, y, { align: 'center' });
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(subtitle, pageWidth / 2, y, { align: 'center' });
    return y + 4;
  };

  const drawSignatures = (afterY: number) => {
    let sigY = afterY + 8;
    if (sigY + 34 > pageHeight - 10) {
      doc.addPage();
      sigY = 20;
    }
    const leftX = marginX + 10;
    const rightX = pageWidth - marginX - 75;
    const placeDate = `${config.kota ? `${config.kota}, ` : ''}${formatPrintDateDMY()}`;

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text('Mengetahui,', leftX, sigY);
    doc.text('Kepala Sekolah', leftX, sigY + 4.3);
    doc.text(placeDate, rightX, sigY);
    doc.text('Guru Mata Pelajaran', rightX, sigY + 4.3);

    const nameY = sigY + 21;
    doc.setFont('helvetica', 'bold');
    doc.text(config.kepalaSekolah || '-', leftX, nameY);
    doc.text(plan.guruNama || '-', rightX, nameY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(formatNipLabel(config.nipKepalaSekolah), leftX, nameY + 4);
    doc.text(formatNipLabel(plan.guruNip), rightX, nameY + 4);
  };

  let hasPrintedSection = false;

  // 1. PEKAN EFEKTIF
  if (mode === 'all' || mode === 'pekan') {
    const startY = drawIdentityHeader(
      'PERHITUNGAN PEKAN EFEKTIF & JAM PELAJARAN EFEKTIF',
      `Mata Pelajaran: ${plan.subjectNama} | Kelas ${plan.tingkat} (${plan.fase}) | Tahun Ajaran ${plan.tahunAjaran}`,
      false,
    );
    hasPrintedSection = true;

    const renderSemesterPekan = (semCfg: SemesterWeekConfig, yPos: number) => {
      const stats = computeSemesterWeekStats(semCfg);
      const body = semCfg.months.map((m, idx) => {
        const st = stats.months[idx];
        const reasonList = (m.nonEffectiveWeeks ?? [])
          .map((w) => `Pekan ${w}: ${m.nonEffectiveReasons?.[String(w)] || 'Tidak Efektif'}`)
          .join('; ');
        return [
          String(idx + 1),
          m.monthName,
          String(st.totalWeeks),
          String(st.nonEffectiveCount),
          String(st.effectiveWeeks),
          reasonList || '-',
        ];
      });

      body.push([
        '',
        `TOTAL SEMESTER ${semCfg.semester.toUpperCase()}`,
        String(stats.totalCalendarWeeks),
        String(stats.totalNonEffectiveWeeks),
        String(stats.totalEffectiveWeeks),
        `${stats.totalEffectiveWeeks} Pekan x ${semCfg.jpPerMinggu} JP = ${stats.totalEffectiveJp} JP (Cadangan ${stats.cadanganJp} JP -> Inti ${stats.usableJp} JP)`,
      ]);

      autoTable(doc, {
        startY: yPos,
        head: [[
          'No',
          `Bulan (Sem. ${semCfg.semester})`,
          'Jml Pekan',
          'Tidak Efektif',
          'Pekan Efektif',
          'Keterangan Pekan Tidak Efektif',
        ]],
        body,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        styles: {
          fontSize: 8,
          cellPadding: 2,
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
          lineWidth: 0.25,
        },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          1: { cellWidth: 38, fontStyle: 'bold' },
          2: { cellWidth: 20, halign: 'center' },
          3: { cellWidth: 22, halign: 'center' },
          4: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
        },
      });
      return ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? yPos) + 5;
    };

    let curY = renderSemesterPekan(plan.ganjilConfig, startY);
    curY = renderSemesterPekan(plan.genapConfig, curY);
    drawSignatures(curY);
  }

  // 2. PROTA
  if (mode === 'all' || mode === 'prota') {
    const startY = drawIdentityHeader(
      'PROGRAM TAHUNAN (PROTA) KURIKULUM MERDEKA',
      `Mata Pelajaran: ${plan.subjectNama} | Kelas ${plan.tingkat} (${plan.fase}) | Tahun Ajaran ${plan.tahunAjaran}`,
      hasPrintedSection,
    );
    hasPrintedSection = true;

    const ganjilTotal = plan.items
      .filter((i) => i.semester === 'Ganjil')
      .reduce((acc, i) => acc + i.alokasiJp, 0);
    const genapTotal = plan.items
      .filter((i) => i.semester === 'Genap')
      .reduce((acc, i) => acc + i.alokasiJp, 0);

    const protaRows = plan.items.map((item, idx) => [
      String(idx + 1),
      item.semester,
      item.kodeTp,
      item.elemenCp,
      item.materiPokok,
      item.tujuanPembelajaran,
      `${item.alokasiJp} JP`,
    ]);
    protaRows.push([
      '',
      'TOTAL',
      '',
      '',
      `Ganjil: ${ganjilTotal} JP · Genap: ${genapTotal} JP`,
      'Total Alokasi Jam Inti Program Tahunan',
      `${ganjilTotal + genapTotal} JP`,
    ]);

    autoTable(doc, {
      startY,
      head: [['No', 'Sem.', 'Kode TP', 'Elemen CP', 'Materi Pokok', 'Tujuan Pembelajaran (ATP)', 'JP']],
      body: protaRows,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: {
        fontSize: 7.8,
        cellPadding: 2,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.25,
        valign: 'top',
      },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 16, halign: 'center' },
        2: { cellWidth: 20, fontStyle: 'bold' },
        3: { cellWidth: 32 },
        4: { cellWidth: 44 },
        6: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
      },
    });
    const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY;
    drawSignatures(lastY);
  }

  // 3. PROMES (Ganjil & Genap)
  if (
    mode === 'all' ||
    mode === 'promes' ||
    mode === 'promes_ganjil' ||
    mode === 'promes_genap'
  ) {
    const renderPromesSemester = (semCfg: SemesterWeekConfig, forcePageBreak: boolean) => {
      const startY = drawIdentityHeader(
        `PROGRAM SEMESTER (PROMES) — SEMESTER ${semCfg.semester.toUpperCase()}`,
        `Mata Pelajaran: ${plan.subjectNama} | Kelas ${plan.tingkat} (${plan.fase}) | ${semCfg.jpPerMinggu} JP/Minggu | Tahun Ajaran ${plan.tahunAjaran}`,
        forcePageBreak,
      );

      const cols = getSemesterWeekColumns(semCfg);
      const semItems = plan.items.filter((i) => i.semester === semCfg.semester);

      const monthHeaders: Array<{ content: string; colSpan?: number; rowSpan?: number }> = [
        { content: 'Kode', rowSpan: 2 },
        { content: 'Tujuan Pembelajaran / Materi Pokok', rowSpan: 2 },
        { content: 'JP', rowSpan: 2 },
        ...semCfg.months.map((m) => ({
          content: m.monthName,
          colSpan: Math.max(1, Math.min(5, m.totalWeeks)),
        })),
      ];
      const weekSubHeaders = cols.map((c) => (c.isEffective ? `P${c.weekNum}` : `X`));

      const body = semItems.map((item) => [
        item.kodeTp,
        `${item.materiPokok}\n${item.tujuanPembelajaran}`,
        String(item.alokasiJp),
        ...cols.map((c) => {
          if (!c.isEffective) return '—';
          const v = item.weekAllocations?.[c.key] ?? 0;
          return v > 0 ? String(v) : '';
        }),
      ]);

      autoTable(doc, {
        startY,
        head: [monthHeaders as never, weekSubHeaders],
        body,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        styles: {
          fontSize: 6.8,
          cellPadding: 1.4,
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          valign: 'middle',
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          halign: 'center',
        },
        columnStyles: {
          0: { cellWidth: 16, fontStyle: 'bold' },
          1: { cellWidth: 68 },
          2: { cellWidth: 9, halign: 'center', fontStyle: 'bold' },
        },
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && hookData.column.index >= 3) {
            const colMeta = cols[hookData.column.index - 3];
            hookData.cell.styles.halign = 'center';
            if (colMeta && !colMeta.isEffective) {
              hookData.cell.styles.fillColor = [254, 243, 199];
              hookData.cell.styles.textColor = [146, 64, 14];
            } else if (hookData.cell.raw && String(hookData.cell.raw).trim() !== '') {
              hookData.cell.styles.fillColor = [204, 251, 241];
              hookData.cell.styles.textColor = [15, 118, 110];
              hookData.cell.styles.fontStyle = 'bold';
            }
          }
        },
      });

      const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY;
      drawSignatures(lastY);
    };

    if (mode !== 'promes_genap') {
      renderPromesSemester(plan.ganjilConfig, hasPrintedSection);
      hasPrintedSection = true;
    }
    if (mode !== 'promes_ganjil') {
      renderPromesSemester(plan.genapConfig, hasPrintedSection);
    }
  }

  doc.save(
    `Prota_Promes_${safeSlug(plan.subjectNama)}_Kls${plan.tingkat}_${safeSlug(plan.tahunAjaran)}.pdf`,
  );
}

function makeDocxCell(
  text: string,
  options?: {
    bold?: boolean;
    fill?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    widthPct?: number;
    size?: number;
    colSpan?: number;
    rowSpan?: number;
  },
): TableCell {
  return new TableCell({
    ...(options?.colSpan ? { columnSpan: options.colSpan } : {}),
    ...(options?.rowSpan ? { rowSpan: options.rowSpan } : {}),
    ...(options?.fill ? { shading: { fill: options.fill } } : {}),
    ...(options?.widthPct ? { width: { size: options.widthPct, type: WidthType.PERCENTAGE } } : {}),
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    },
    children: text.split('\n').map(
      (line) =>
        new Paragraph({
          alignment: options?.align ?? AlignmentType.LEFT,
          spacing: { before: 40, after: 40 },
          children: [
            new TextRun({
              text: line,
              bold: Boolean(options?.bold),
              size: options?.size ?? 17,
              font: 'Calibri',
            }),
          ],
        }),
    ),
  });
}

function buildDocxSignatureTable(
  plan: Omit<ProtaPromesPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
): Table {
  const placeDate = `${config.kota ? `${config.kota}, ` : ''}${formatPrintDateDMY()}`;
  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorder,
            children: [
              new Paragraph({ children: [new TextRun({ text: 'Mengetahui,', size: 19, font: 'Calibri' })] }),
              new Paragraph({ children: [new TextRun({ text: 'Kepala Sekolah', size: 19, font: 'Calibri' })] }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({ children: [new TextRun({ text: config.kepalaSekolah || '-', bold: true, underline: {}, size: 19, font: 'Calibri' })] }),
              new Paragraph({ children: [new TextRun({ text: formatNipLabel(config.nipKepalaSekolah), size: 17, font: 'Calibri' })] }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorder,
            children: [
              new Paragraph({ children: [new TextRun({ text: placeDate, size: 19, font: 'Calibri' })] }),
              new Paragraph({ children: [new TextRun({ text: 'Guru Mata Pelajaran', size: 19, font: 'Calibri' })] }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({ children: [new TextRun({ text: plan.guruNama || '-', bold: true, underline: {}, size: 19, font: 'Calibri' })] }),
              new Paragraph({ children: [new TextRun({ text: formatNipLabel(plan.guruNip), size: 17, font: 'Calibri' })] }),
            ],
          }),
        ],
      }),
    ],
  });
}

export async function exportProtaPromesDocx(
  plan: Omit<ProtaPromesPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
): Promise<void> {
  const buildPekanTable = (semCfg: SemesterWeekConfig) => {
    const stats = computeSemesterWeekStats(semCfg);
    const rows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          makeDocxCell('No', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell(`Bulan (Sem. ${semCfg.semester})`, { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Jml Pekan', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Tdk Efektif', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Efektif', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Keterangan Pekan Tidak Efektif', { bold: true, fill: 'F1F5F9' }),
        ],
      }),
    ];
    semCfg.months.forEach((m, idx) => {
      const st = stats.months[idx];
      const reasons = (m.nonEffectiveWeeks ?? [])
        .map((w) => `Pekan ${w}: ${m.nonEffectiveReasons?.[String(w)] || 'Tidak Efektif'}`)
        .join('; ');
      rows.push(
        new TableRow({
          children: [
            makeDocxCell(String(idx + 1), { align: AlignmentType.CENTER }),
            makeDocxCell(m.monthName, { bold: true }),
            makeDocxCell(String(st.totalWeeks), { align: AlignmentType.CENTER }),
            makeDocxCell(String(st.nonEffectiveCount), { align: AlignmentType.CENTER }),
            makeDocxCell(String(st.effectiveWeeks), { bold: true, align: AlignmentType.CENTER }),
            makeDocxCell(reasons || '-'),
          ],
        }),
      );
    });
    rows.push(
      new TableRow({
        children: [
          makeDocxCell('', { fill: 'F8FAFC' }),
          makeDocxCell(`Total Sem. ${semCfg.semester}`, { bold: true, fill: 'F8FAFC' }),
          makeDocxCell(String(stats.totalCalendarWeeks), { bold: true, fill: 'F8FAFC', align: AlignmentType.CENTER }),
          makeDocxCell(String(stats.totalNonEffectiveWeeks), { bold: true, fill: 'F8FAFC', align: AlignmentType.CENTER }),
          makeDocxCell(String(stats.totalEffectiveWeeks), { bold: true, fill: 'F8FAFC', align: AlignmentType.CENTER }),
          makeDocxCell(
            `${stats.totalEffectiveWeeks} Pekan x ${semCfg.jpPerMinggu} JP = ${stats.totalEffectiveJp} JP (Cadangan ${stats.cadanganJp} JP -> Inti ${stats.usableJp} JP)`,
            { bold: true, fill: 'F8FAFC' },
          ),
        ],
      }),
    );
    return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows });
  };

  const buildProtaTable = () => {
    const rows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          makeDocxCell('No', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Sem.', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Kode TP', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Elemen CP', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Materi Pokok', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Tujuan Pembelajaran (ATP)', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('JP', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
        ],
      }),
    ];
    plan.items.forEach((item, idx) => {
      rows.push(
        new TableRow({
          children: [
            makeDocxCell(String(idx + 1), { align: AlignmentType.CENTER }),
            makeDocxCell(item.semester, { align: AlignmentType.CENTER }),
            makeDocxCell(item.kodeTp, { bold: true }),
            makeDocxCell(item.elemenCp),
            makeDocxCell(item.materiPokok),
            makeDocxCell(item.tujuanPembelajaran),
            makeDocxCell(String(item.alokasiJp), { bold: true, align: AlignmentType.CENTER }),
          ],
        }),
      );
    });
    return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows });
  };

  const buildPromesTable = (semCfg: SemesterWeekConfig) => {
    const cols = getSemesterWeekColumns(semCfg);
    const semItems = plan.items.filter((i) => i.semester === semCfg.semester);
    const rows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          makeDocxCell('Kode', { bold: true, fill: 'F1F5F9', rowSpan: 2, size: 15 }),
          makeDocxCell('Materi / Tujuan Pembelajaran', { bold: true, fill: 'F1F5F9', rowSpan: 2, size: 15 }),
          makeDocxCell('JP', { bold: true, fill: 'F1F5F9', rowSpan: 2, align: AlignmentType.CENTER, size: 15 }),
          ...semCfg.months.map((m) =>
            makeDocxCell(m.monthName, {
              bold: true,
              fill: 'F1F5F9',
              align: AlignmentType.CENTER,
              colSpan: Math.max(1, Math.min(5, m.totalWeeks)),
              size: 14,
            }),
          ),
        ],
      }),
      new TableRow({
        tableHeader: true,
        children: cols.map((c) =>
          makeDocxCell(c.isEffective ? `${c.weekNum}` : 'X', {
            bold: true,
            fill: c.isEffective ? 'F1F5F9' : 'FEF3C7',
            align: AlignmentType.CENTER,
            size: 13,
          }),
        ),
      }),
    ];

    semItems.forEach((item) => {
      rows.push(
        new TableRow({
          children: [
            makeDocxCell(item.kodeTp, { bold: true, size: 14 }),
            makeDocxCell(`${item.materiPokok}\n${item.tujuanPembelajaran}`, { size: 14 }),
            makeDocxCell(String(item.alokasiJp), { bold: true, align: AlignmentType.CENTER, size: 14 }),
            ...cols.map((c) => {
              if (!c.isEffective) {
                return makeDocxCell('-', { fill: 'FEF3C7', align: AlignmentType.CENTER, size: 13 });
              }
              const v = item.weekAllocations?.[c.key] ?? 0;
              return makeDocxCell(v > 0 ? String(v) : '', {
                bold: v > 0,
                fill: v > 0 ? 'CCFBF1' : undefined,
                align: AlignmentType.CENTER,
                size: 13,
              });
            }),
          ],
        }),
      );
    });
    return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows });
  };

  const kopBlocks = await buildDocxKopSuratBlocks(config, {
    extraLine: `${plan.subjectNama} · Kelas ${plan.tingkat} (${plan.fase}) · Tahun Ajaran ${plan.tahunAjaran}`,
  });

  const doc = new Document({
    sections: [
      {
        properties: { page: { size: { orientation: PageOrientation.LANDSCAPE } } },
        children: [
          ...kopBlocks,
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 120, after: 100 },
            children: [
              new TextRun({
                text: `PERANGKAT PERENCANAAN PEMBELAJARAN: PEKAN EFEKTIF, PROTA & PROMES`,
                bold: true,
                size: 24,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 120, after: 80 },
            children: [
              new TextRun({
                text: `1. RINCIAN PEKAN EFEKTIF (${plan.subjectNama} — Kelas ${plan.tingkat})`,
                bold: true,
                size: 20,
                font: 'Calibri',
              }),
            ],
          }),
          buildPekanTable(plan.ganjilConfig),
          new Paragraph({ text: '' }),
          buildPekanTable(plan.genapConfig),
          new Paragraph({
            pageBreakBefore: true,
            spacing: { before: 80, after: 80 },
            children: [
              new TextRun({
                text: `2. PROGRAM TAHUNAN (PROTA) — ${plan.subjectNama} KELAS ${plan.tingkat} (${plan.tahunAjaran})`,
                bold: true,
                size: 20,
                font: 'Calibri',
              }),
            ],
          }),
          buildProtaTable(),
          new Paragraph({
            pageBreakBefore: true,
            spacing: { before: 80, after: 80 },
            children: [
              new TextRun({
                text: `3A. PROGRAM SEMESTER (PROMES) — SEMESTER GANJIL`,
                bold: true,
                size: 20,
                font: 'Calibri',
              }),
            ],
          }),
          buildPromesTable(plan.ganjilConfig),
          new Paragraph({
            pageBreakBefore: true,
            spacing: { before: 80, after: 80 },
            children: [
              new TextRun({
                text: `3B. PROGRAM SEMESTER (PROMES) — SEMESTER GENAP`,
                bold: true,
                size: 20,
                font: 'Calibri',
              }),
            ],
          }),
          buildPromesTable(plan.genapConfig),
          new Paragraph({ text: '' }),
          buildDocxSignatureTable(plan, config),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(
    blob,
    `Prota_Promes_${safeSlug(plan.subjectNama)}_Kls${plan.tingkat}_${safeSlug(plan.tahunAjaran)}.docx`,
  );
}

export function exportProtaPromesExcel(
  plan: Omit<ProtaPromesPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Pekan Efektif
  const pekanRows: Array<Array<string | number>> = [
    [config.namaSekolah],
    [`RINCIAN PEKAN EFEKTIF — ${plan.subjectNama} KELAS ${plan.tingkat} (${plan.tahunAjaran})`],
    [],
  ];
  const appendSemPekan = (semCfg: SemesterWeekConfig) => {
    const stats = computeSemesterWeekStats(semCfg);
    pekanRows.push([`SEMESTER ${semCfg.semester.toUpperCase()} (${semCfg.jpPerMinggu} JP/Minggu, Cadangan ${semCfg.cadanganJp} JP)`]);
    pekanRows.push(['No', 'Bulan', 'Jumlah Pekan', 'Pekan Tidak Efektif', 'Pekan Efektif', 'Jam Efektif (JP)', 'Keterangan']);
    semCfg.months.forEach((m, idx) => {
      const st = stats.months[idx];
      const reasons = (m.nonEffectiveWeeks ?? [])
        .map((w) => `P${w}: ${m.nonEffectiveReasons?.[String(w)] || 'Tidak Efektif'}`)
        .join('; ');
      pekanRows.push([
        idx + 1,
        m.monthName,
        st.totalWeeks,
        st.nonEffectiveCount,
        st.effectiveWeeks,
        st.effectiveWeeks * semCfg.jpPerMinggu,
        reasons || '-',
      ]);
    });
    pekanRows.push([
      '',
      'TOTAL',
      stats.totalCalendarWeeks,
      stats.totalNonEffectiveWeeks,
      stats.totalEffectiveWeeks,
      stats.totalEffectiveJp,
      `JP Inti Tatap Muka = ${stats.usableJp} JP`,
    ]);
    pekanRows.push([]);
  };
  appendSemPekan(plan.ganjilConfig);
  appendSemPekan(plan.genapConfig);
  const wsPekan = XLSX.utils.aoa_to_sheet(pekanRows);
  XLSX.utils.book_append_sheet(wb, wsPekan, 'Pekan Efektif');

  // Sheet 2: Prota
  const protaRows: Array<Array<string | number>> = [
    [config.namaSekolah],
    [`PROGRAM TAHUNAN (PROTA) — ${plan.subjectNama} KELAS ${plan.tingkat} (${plan.tahunAjaran})`],
    [],
    ['No', 'Semester', 'Kode TP', 'Elemen CP', 'Materi Pokok', 'Tujuan Pembelajaran', 'Alokasi JP', 'Dimensi Profil Lulusan'],
    ...plan.items.map((it, idx) => [
      idx + 1,
      it.semester,
      it.kodeTp,
      it.elemenCp,
      it.materiPokok,
      it.tujuanPembelajaran,
      it.alokasiJp,
      it.profilLulusan,
    ]),
  ];
  const wsProta = XLSX.utils.aoa_to_sheet(protaRows);
  XLSX.utils.book_append_sheet(wb, wsProta, 'Prota');

  // Sheet 3: Promes
  const promesRows: Array<Array<string | number>> = [];
  const appendSemPromes = (semCfg: SemesterWeekConfig) => {
    const cols = getSemesterWeekColumns(semCfg);
    const semItems = plan.items.filter((i) => i.semester === semCfg.semester);
    promesRows.push([`PROGRAM SEMESTER ${semCfg.semester.toUpperCase()} — ${plan.subjectNama} KELAS ${plan.tingkat}`]);
    promesRows.push([
      'Kode TP',
      'Materi Pokok',
      'Tujuan Pembelajaran',
      'Alokasi JP',
      'Terjadwal JP',
      ...cols.map((c) => `${c.monthName} P${c.weekNum}${c.isEffective ? '' : ' (X)'}`),
    ]);
    for (const item of semItems) {
      promesRows.push([
        item.kodeTp,
        item.materiPokok,
        item.tujuanPembelajaran,
        item.alokasiJp,
        getItemScheduledJp(item, semCfg),
        ...cols.map((c) => (!c.isEffective ? 'X' : item.weekAllocations?.[c.key] || '')),
      ]);
    }
    promesRows.push([]);
  };
  appendSemPromes(plan.ganjilConfig);
  appendSemPromes(plan.genapConfig);
  const wsPromes = XLSX.utils.aoa_to_sheet(promesRows);
  XLSX.utils.book_append_sheet(wb, wsPromes, 'Promes');

  XLSX.writeFile(
    wb,
    `Prota_Promes_${safeSlug(plan.subjectNama)}_Kls${plan.tingkat}_${safeSlug(plan.tahunAjaran)}.xlsx`,
  );
}
