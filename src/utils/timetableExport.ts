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
  Classroom,
  DatabaseState,
  SchoolTimetable,
  WeekdayName,
} from '../types/curriculum.ts';
import { compareClasses, compareClassNames } from './classOrder.ts';
import { buildDocxKopSuratBlocks, drawKopSuratPdf } from './kopSuratHelper.ts';
import { normalizeTeacherName } from './teacherDirectory.ts';
import {
  analyzeTimetable,
  buildDayTimeline,
  buildPeriodTimeLookup,
  buildScheduleDaySections,
  formatTimetableTitikMangsa,
  getDayGroupLabel,
  getScheduledClasses,
} from './timetableScheduler.ts';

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
  return (raw || 'Jadwal')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export interface TimetableExportOptions {
  mode: 'class' | 'all_classes' | 'master_matrix' | 'teacher';
  classId?: string;
  teacherKey?: string;
}

export function exportTimetablePdf(
  timetable: SchoolTimetable,
  db: DatabaseState,
  options: TimetableExportOptions,
) {
  const orderedClasses = getScheduledClasses(db, timetable);
  const useA3 = options.mode === 'master_matrix' && orderedClasses.length > 9;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: useA3 ? 'a3' : 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const scheduleSections = buildScheduleDaySections(timetable);
  const analysis = analyzeTimetable(timetable, db);

  const renderSignatures = (startY: number) => {
    const pageH = doc.internal.pageSize.getHeight();
    let sigY = startY + 6;
    if (sigY + 28 > pageH - 10) {
      doc.addPage();
      sigY = 20;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);

    doc.text('Mengetahui,', 22, sigY);
    doc.text('Kepala Sekolah', 22, sigY + 4.2);
    doc.setFont('helvetica', 'bold');
    doc.text(db.config.kepalaSekolah || '-', 22, sigY + 20);
    doc.setFont('helvetica', 'normal');
    doc.text(
      db.config.nipKepalaSekolah ? `NIP. ${db.config.nipKepalaSekolah}` : 'NIP. -',
      22,
      sigY + 24,
    );

    const rightX = pageWidth - 82;
    doc.text(formatTimetableTitikMangsa(timetable, db.config), rightX, sigY);
    doc.text('Waka Urusan Kurikulum', rightX, sigY + 4.2);
    doc.setFont('helvetica', 'bold');
    doc.text(db.config.wakaKurikulum || '-', rightX, sigY + 20);
    doc.setFont('helvetica', 'normal');
    doc.text(
      db.config.nipWakaKurikulum ? `NIP. ${db.config.nipWakaKurikulum}` : 'NIP. -',
      rightX,
      sigY + 24,
    );
  };

  const renderClassPage = (cls: Classroom, isFirstPage: boolean) => {
    if (!isFirstPage) doc.addPage();
    let y = drawKopSuratPdf(doc, db.config, {
      marginX: 12,
      topY: 8,
      compact: true,
      extraLine: `Jadwal Pelajaran · Semester ${db.config.semester} TA ${db.config.tahunAjaran}`,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `JADWAL PELAJARAN KELAS ${cls.nama.toUpperCase()}`,
      pageWidth / 2,
      y,
      { align: 'center' },
    );
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Wali Kelas: ${cls.waliKelas || '-'}   ·   Tahun Ajaran ${db.config.tahunAjaran} (${db.config.semester})`,
      pageWidth / 2,
      y,
      { align: 'center' },
    );
    y += 4;

    let curY = y;
    for (const sec of scheduleSections) {
      const pageH = doc.internal.pageSize.getHeight();
      if (curY + 32 > pageH - 12) {
        doc.addPage();
        curY = 14;
      }
      const isJumat = sec.key === 'jumat';
      const isSabtu = sec.key === 'sabtu';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(isJumat ? 6 : isSabtu ? 55 : 15, isJumat ? 95 : isSabtu ? 48 : 23, isJumat ? 70 : isSabtu ? 163 : 42);
      doc.text(`${sec.title.toUpperCase()} — ${sec.subtitle}`, 12, curY);
      curY += 2.2;

      const head = [['Jam', ...sec.days]];
      const body = sec.rows.map((row) => {
        if (row.rowType === 'break') {
          return [
            row.isSpecialActivity ? 'Kegiatan' : row.label,
            ...sec.days.map((d) => {
              const t = row.timeByDay.get(d);
              return t ? `${row.label} (${t})` : '—';
            }),
          ];
        }
        const pNum = row.periodNumber!;
        return [
          `Jam ${pNum}`,
          ...sec.days.map((d) => {
            const maxP = Number(timetable.dayPeriodCounts?.[d] ?? 0);
            if (pNum > maxP) return '—';
            const timeline = buildPeriodTimeLookup(d, timetable).get(pNum);
            if (timeline && !timeline.isTeachingSlot) {
              return `${timeline.breakRule?.label ?? 'Kegiatan'}\n(${timeline.timeLabel})`;
            }
            const slot = timetable.slots.find(
              (s) => s.classId === cls.id && s.day === d && s.period === pNum,
            );
            const timeStr = timeline?.timeLabel ?? '';
            if (!slot) return timeStr ? `Kosong (${timeStr})` : '-';
            return `${slot.subjectNama}\n${slot.teacherName}${timeStr ? ` · ${timeStr}` : ''}`;
          }),
        ];
      });

      const headFill: [number, number, number] = isJumat
        ? [5, 150, 105]
        : isSabtu
          ? [79, 70, 229]
          : [15, 118, 110];

      autoTable(doc, {
        startY: curY,
        head,
        body,
        theme: 'grid',
        margin: { left: 12, right: 12 },
        styles: {
          fontSize: 6.8,
          cellPadding: 1.4,
          valign: 'middle',
          halign: 'center',
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: headFill,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.5,
        },
        columnStyles: {
          0: { cellWidth: 20, fontStyle: 'bold', fillColor: [248, 250, 252] },
        },
        didParseCell: (data) => {
          if (data.section === 'body') {
            const rowInfo = sec.rows[data.row.index];
            if (rowInfo?.rowType === 'break') {
              if (rowInfo.isSpecialActivity) {
                data.cell.styles.fillColor = isJumat ? [209, 250, 229] : [224, 231, 255];
                data.cell.styles.textColor = isJumat ? [6, 95, 70] : [55, 48, 163];
              } else {
                data.cell.styles.fillColor = [254, 243, 199];
                data.cell.styles.textColor = [146, 64, 14];
              }
              data.cell.styles.fontStyle = 'bold';
            }
          }
        },
      });

      curY =
        ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
          ?.finalY ?? curY + 45) + 4;
    }
    renderSignatures(curY);
  };

  if (options.mode === 'class') {
    const target =
      orderedClasses.find((c) => c.id === options.classId) ?? orderedClasses[0];
    if (!target) return;
    renderClassPage(target, true);
    doc.save(`Jadwal_Kelas_${safeSlug(target.nama)}.pdf`);
    return;
  }

  if (options.mode === 'all_classes') {
    orderedClasses.forEach((cls, idx) => {
      renderClassPage(cls, idx === 0);
    });
    doc.save(
      `Jadwal_Semua_Kelas_${safeSlug(db.config.namaSekolah)}.pdf`,
    );
    return;
  }

  if (options.mode === 'master_matrix') {
    let y = drawKopSuratPdf(doc, db.config, {
      marginX: 10,
      topY: 7,
      compact: true,
      extraLine: `Jadwal Induk Semua Kelas & Semua Hari · Semester ${db.config.semester} TA ${db.config.tahunAjaran}`,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(useA3 ? 13 : 10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      'JADWAL PELAJARAN LENGKAP (SEMUA KELAS & SEMUA HARI)',
      pageWidth / 2,
      y,
      { align: 'center' },
    );
    y += 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(useA3 ? 9 : 7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${orderedClasses.length} Kelas (${orderedClasses.map((c) => c.nama).join(', ')})   ·   TA ${db.config.tahunAjaran} (${db.config.semester})`,
      pageWidth / 2,
      y,
      { align: 'center' },
    );
    y += 3.5;

    const totalCols = 2 + orderedClasses.length;
    const head = [['Jam', 'Waktu', ...orderedClasses.map((c) => `Kls ${c.nama}`)]];
    const body: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
    const showFullSubjectName = orderedClasses.length <= 6;

    for (const day of timetable.days) {
      const isJumat = day === 'Jumat';
      const isSabtu = day === 'Sabtu';
      const dayLabel = `${day.toUpperCase()} — ${getDayGroupLabel(day)}`;
      body.push([
        {
          content: dayLabel,
          colSpan: totalCols,
          styles: {
            halign: 'left',
            fontStyle: 'bold',
            fontSize: useA3 ? 8 : 6.8,
            fillColor: isJumat ? [209, 250, 229] : isSabtu ? [224, 231, 255] : [204, 240, 238],
            textColor: isJumat ? [6, 95, 70] : isSabtu ? [55, 48, 163] : [9, 79, 88],
            cellPadding: 1.5,
          },
        },
      ]);

      const timeline = buildDayTimeline(day, timetable);
      for (const item of timeline) {
        if (item.kind === 'break') {
          const isSpecial =
            /kokurikuler|ekstrakurikuler|upacara|jumat|senam|literasi|pembiasaan/i.test(
              item.breakRule?.label ?? '',
            );
          body.push([
            {
              content: item.periodNumber ? `J${item.periodNumber}` : isSpecial ? 'Keg.' : 'Jeda',
              styles: {
                fontStyle: 'bold',
                fillColor: isSpecial
                  ? isJumat
                    ? [236, 253, 245]
                    : [238, 242, 255]
                  : [254, 243, 199],
                textColor: isSpecial
                  ? isJumat
                    ? [6, 95, 70]
                    : [55, 48, 163]
                  : [146, 64, 14],
              },
            },
            {
              content: item.timeLabel,
              styles: {
                fillColor: isSpecial
                  ? isJumat
                    ? [236, 253, 245]
                    : [238, 242, 255]
                  : [254, 243, 199],
                textColor: isSpecial
                  ? isJumat
                    ? [6, 95, 70]
                    : [55, 48, 163]
                  : [146, 64, 14],
              },
            },
            {
              content: item.breakRule?.label ?? 'Istirahat',
              colSpan: orderedClasses.length,
              styles: {
                fontStyle: 'bold',
                halign: 'center',
                fillColor: isSpecial
                  ? isJumat
                    ? [236, 253, 245]
                    : [238, 242, 255]
                  : [254, 243, 199],
                textColor: isSpecial
                  ? isJumat
                    ? [6, 95, 70]
                    : [55, 48, 163]
                  : [146, 64, 14],
              },
            },
          ]);
          continue;
        }

        const pNum = item.periodNumber!;
        body.push([
          `${pNum}`,
          item.timeLabel,
          ...orderedClasses.map((cls) => {
            const slot = timetable.slots.find(
              (s) => s.classId === cls.id && s.day === day && s.period === pNum,
            );
            if (!slot) return '—';
            const label = showFullSubjectName
              ? slot.subjectNama
              : slot.subjectKode || slot.subjectNama.slice(0, 10);
            const teacherShort = (slot.teacherName || '').split(',')[0].trim();
            return teacherShort ? `${label}\n${teacherShort}` : label;
          }),
        ]);
      }
    }

    const baseFont = useA3 ? 6.5 : orderedClasses.length > 7 ? 5.2 : 6.0;
    autoTable(doc, {
      startY: y,
      head,
      body,
      theme: 'grid',
      margin: { left: 10, right: 10 },
      styles: {
        fontSize: baseFont,
        cellPadding: useA3 ? 1.2 : 0.9,
        valign: 'middle',
        halign: 'center',
        lineColor: [148, 163, 184],
        lineWidth: 0.18,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [13, 115, 125],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: useA3 ? 7.5 : 6.5,
      },
      columnStyles: {
        0: { cellWidth: useA3 ? 11 : 8.5, fontStyle: 'bold', fillColor: [248, 250, 252] },
        1: { cellWidth: useA3 ? 22 : 17.5, fillColor: [248, 250, 252] },
      },
    });

    const finalY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY ?? y + 100);
    renderSignatures(finalY);
    doc.save(
      `Jadwal_Lengkap_Semua_Kelas_Hari_${safeSlug(db.config.namaSekolah)}.pdf`,
    );
    return;
  }

  // Teacher mode
  const teacherInfo =
    analysis.teacherWorkloads.find((t) => t.teacherKey === options.teacherKey) ??
    analysis.teacherWorkloads[0];
  if (!teacherInfo) return;

  let y = drawKopSuratPdf(doc, db.config, {
    marginX: 12,
    topY: 8,
    compact: true,
    extraLine: `Jadwal Mengajar Guru · Semester ${db.config.semester} TA ${db.config.tahunAjaran}`,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('JADWAL MENGAJAR GURU', pageWidth / 2, y, { align: 'center' });
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Guru: ${teacherInfo.teacherName}${teacherInfo.teacherNip ? ` (NIP. ${teacherInfo.teacherNip})` : ''}   ·   Total Beban: ${teacherInfo.scheduledJp} JP/Minggu`,
    pageWidth / 2,
    y,
    { align: 'center' },
  );
  y += 4;

  const classMap = new Map(db.classes.map((c) => [c.id, c]));
  let curY = y;
  for (const sec of scheduleSections) {
    const pageH = doc.internal.pageSize.getHeight();
    if (curY + 32 > pageH - 12) {
      doc.addPage();
      curY = 14;
    }
    const isJumat = sec.key === 'jumat';
    const isSabtu = sec.key === 'sabtu';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(isJumat ? 6 : isSabtu ? 55 : 15, isJumat ? 95 : isSabtu ? 48 : 23, isJumat ? 70 : isSabtu ? 163 : 42);
    doc.text(`${sec.title.toUpperCase()} — ${sec.subtitle}`, 12, curY);
    curY += 2.2;

    const head = [['Jam', ...sec.days]];
    const body = sec.rows.map((row) => {
      if (row.rowType === 'break') {
        return [
          row.isSpecialActivity ? 'Kegiatan' : row.label,
          ...sec.days.map((d) => {
            const t = row.timeByDay.get(d);
            return t ? `${row.label} (${t})` : '—';
          }),
        ];
      }
      const pNum = row.periodNumber!;
      return [
        `Jam ${pNum}`,
        ...sec.days.map((d) => {
          const maxP = Number(timetable.dayPeriodCounts?.[d] ?? 0);
          if (pNum > maxP) return '—';
          const timeline = buildPeriodTimeLookup(d, timetable).get(pNum);
          if (timeline && !timeline.isTeachingSlot) {
            return `${timeline.breakRule?.label ?? 'Kegiatan'}`;
          }
          const matched = timetable.slots
            .filter(
              (s) =>
                normalizeTeacherName(s.teacherName) === teacherInfo.teacherKey &&
                s.day === d &&
                s.period === pNum,
            )
            .sort((a, b) => {
              const ca = classMap.get(a.classId);
              const cb = classMap.get(b.classId);
              if (ca && cb) return compareClasses(ca, cb);
              return compareClassNames(ca?.nama ?? a.classId, cb?.nama ?? b.classId);
            });
          const timeStr = timeline?.timeLabel ?? '';
          if (matched.length === 0) return timeStr ? `— (${timeStr})` : '—';
          return matched
            .map(
              (s) =>
                `Kelas ${classMap.get(s.classId)?.nama ?? s.classId} · ${s.subjectNama}${timeStr ? ` (${timeStr})` : ''}`,
            )
            .join('\n');
        }),
      ];
    });

    const headFill: [number, number, number] = isJumat
      ? [5, 150, 105]
      : isSabtu
        ? [79, 70, 229]
        : [15, 118, 110];

    autoTable(doc, {
      startY: curY,
      head,
      body,
      theme: 'grid',
      margin: { left: 12, right: 12 },
      styles: {
        fontSize: 6.8,
        cellPadding: 1.4,
        valign: 'middle',
        halign: 'center',
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: headFill,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      columnStyles: {
        0: { cellWidth: 20, fontStyle: 'bold', fillColor: [248, 250, 252] },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const rowInfo = sec.rows[data.row.index];
          if (rowInfo?.rowType === 'break') {
            if (rowInfo.isSpecialActivity) {
              data.cell.styles.fillColor = isJumat ? [209, 250, 229] : [224, 231, 255];
              data.cell.styles.textColor = isJumat ? [6, 95, 70] : [55, 48, 163];
            } else {
              data.cell.styles.fillColor = [254, 243, 199];
              data.cell.styles.textColor = [146, 64, 14];
            }
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });

    curY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY ?? curY + 45) + 4;
  }

  renderSignatures(curY);
  doc.save(`Jadwal_Mengajar_${safeSlug(teacherInfo.teacherName)}.pdf`);
}

export async function exportTimetableDocx(
  timetable: SchoolTimetable,
  db: DatabaseState,
  options: TimetableExportOptions,
) {
  const orderedClasses = getScheduledClasses(db, timetable);
  const scheduleSections = buildScheduleDaySections(timetable);
  const kopBlocks = await buildDocxKopSuratBlocks(db.config, {
    extraLine: `Jadwal Pelajaran · Semester ${db.config.semester} TA ${db.config.tahunAjaran}`,
  });

  const makeSignatureTable = () =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 55, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({ children: [new TextRun({ text: 'Mengetahui,', size: 18, font: 'Calibri' })] }),
                new Paragraph({ children: [new TextRun({ text: 'Kepala Sekolah', size: 18, font: 'Calibri' })] }),
                new Paragraph({ spacing: { before: 420 }, children: [new TextRun({ text: db.config.kepalaSekolah || '-', bold: true, underline: {}, size: 18, font: 'Calibri' })] }),
                new Paragraph({ children: [new TextRun({ text: `NIP. ${db.config.nipKepalaSekolah || '-'}`, size: 18, font: 'Calibri' })] }),
              ],
            }),
            new TableCell({
              width: { size: 45, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({ children: [new TextRun({ text: formatTimetableTitikMangsa(timetable, db.config), size: 18, font: 'Calibri' })] }),
                new Paragraph({ children: [new TextRun({ text: 'Waka Urusan Kurikulum', size: 18, font: 'Calibri' })] }),
                new Paragraph({ spacing: { before: 420 }, children: [new TextRun({ text: db.config.wakaKurikulum || '-', bold: true, underline: {}, size: 18, font: 'Calibri' })] }),
                new Paragraph({ children: [new TextRun({ text: `NIP. ${db.config.nipWakaKurikulum || '-'}`, size: 18, font: 'Calibri' })] }),
              ],
            }),
          ],
        }),
      ],
    });

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  };

  const makeCell = (lines: string[], bold = false, fill?: string, color?: string, size = 16) =>
    new TableCell({
      borders: cellBorder,
      shading: fill ? { fill } : undefined,
      children: lines.map(
        (line, idx) =>
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 20, after: 20 },
            children: [
              new TextRun({
                text: line,
                bold: bold || idx === 0,
                size,
                font: 'Calibri',
                color,
              }),
            ],
          }),
      ),
    });

  if (options.mode === 'master_matrix') {
    const headerRow = new TableRow({
      tableHeader: true,
      children: [
        makeCell(['Jam'], true, '0D737D', 'FFFFFF', 14),
        makeCell(['Waktu'], true, '0D737D', 'FFFFFF', 14),
        ...orderedClasses.map((c) => makeCell([`Kls ${c.nama}`], true, '0D737D', 'FFFFFF', 14)),
      ],
    });
    const matrixRows: TableRow[] = [headerRow];
    for (const day of timetable.days) {
      const isJumat = day === 'Jumat';
      const isSabtu = day === 'Sabtu';
      const dayFill = isJumat ? 'D1FAE5' : isSabtu ? 'E0E7FF' : 'CCF0EE';
      matrixRows.push(
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 2 + orderedClasses.length,
              borders: cellBorder,
              shading: { fill: dayFill },
              children: [
                new Paragraph({
                  spacing: { before: 30, after: 30 },
                  children: [
                    new TextRun({
                      text: `${day.toUpperCase()} — ${getDayGroupLabel(day)}`,
                      bold: true,
                      size: 15,
                      font: 'Calibri',
                      color: isJumat ? '065F46' : isSabtu ? '3730A3' : '094F58',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      );
      const timeline = buildDayTimeline(day, timetable);
      for (const item of timeline) {
        if (item.kind === 'break') {
          const isSpecial =
            /kokurikuler|ekstrakurikuler|upacara|jumat|senam|literasi|pembiasaan/i.test(
              item.breakRule?.label ?? '',
            );
          const brFill = isSpecial
            ? isJumat
              ? 'ECFDF5'
              : 'EEF2FF'
            : 'FEF3C7';
          matrixRows.push(
            new TableRow({
              children: [
                makeCell([item.periodNumber ? `J${item.periodNumber}` : 'Keg.'], true, brFill),
                makeCell([item.timeLabel], true, brFill),
                new TableCell({
                  columnSpan: orderedClasses.length,
                  borders: cellBorder,
                  shading: { fill: brFill },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new TextRun({
                          text: item.breakRule?.label ?? 'Istirahat',
                          bold: true,
                          size: 14,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          );
          continue;
        }
        const pNum = item.periodNumber!;
        matrixRows.push(
          new TableRow({
            children: [
              makeCell([`${pNum}`], true, 'F8FAFC'),
              makeCell([item.timeLabel], false, 'F8FAFC'),
              ...orderedClasses.map((cls) => {
                const slot = timetable.slots.find(
                  (s) => s.classId === cls.id && s.day === day && s.period === pNum,
                );
                if (!slot) return makeCell(['—']);
                const code = orderedClasses.length <= 6 ? slot.subjectNama : slot.subjectKode || slot.subjectNama.slice(0, 10);
                const tShort = (slot.teacherName || '').split(',')[0].trim();
                return makeCell(tShort ? [code, tShort] : [code]);
              }),
            ],
          }),
        );
      }
    }

    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: { orientation: PageOrientation.LANDSCAPE },
              margin: { top: 500, bottom: 500, left: 450, right: 450 },
            },
          },
          children: [
            ...kopBlocks,
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 60 },
              children: [
                new TextRun({
                  text: 'JADWAL PELAJARAN LENGKAP (SEMUA KELAS & SEMUA HARI)',
                  bold: true,
                  size: 22,
                  font: 'Calibri',
                }),
              ],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 100 },
              children: [
                new TextRun({
                  text: `${orderedClasses.length} Kelas (${orderedClasses.map((c) => c.nama).join(', ')}) · TA ${db.config.tahunAjaran} (${db.config.semester})`,
                  size: 16,
                  font: 'Calibri',
                  color: '475569',
                }),
              ],
            }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: matrixRows,
            }),
            new Paragraph({ spacing: { before: 180, after: 40 }, children: [] }),
            makeSignatureTable(),
          ],
        },
      ],
    });
    const blob = await Packer.toBlob(doc);
    downloadBlob(
      blob,
      `Jadwal_Lengkap_Semua_Kelas_Hari_${safeSlug(db.config.namaSekolah)}.docx`,
    );
    return;
  }

  const targetClasses =
    options.mode === 'class'
      ? orderedClasses.filter((c) => c.id === options.classId).slice(0, 1)
      : orderedClasses;

  const sections = targetClasses.map((cls) => {
    const groupChildren: Array<Paragraph | Table> = [];
    for (const sec of scheduleSections) {
      const isJumat = sec.key === 'jumat';
      const isSabtu = sec.key === 'sabtu';
      const headFill = isJumat ? '059669' : isSabtu ? '4F46E5' : '0F766E';

      groupChildren.push(
        new Paragraph({
          spacing: { before: 140, after: 40 },
          children: [
            new TextRun({
              text: `${sec.title} — ${sec.subtitle}`,
              bold: true,
              size: 18,
              font: 'Calibri',
              color: headFill,
            }),
          ],
        }),
      );

      const headerRow = new TableRow({
        tableHeader: true,
        children: [
          new TableCell({
            borders: cellBorder,
            shading: { fill: headFill },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'Jam',
                    bold: true,
                    size: 16,
                    font: 'Calibri',
                    color: 'FFFFFF',
                  }),
                ],
              }),
            ],
          }),
          ...sec.days.map(
            (d) =>
              new TableCell({
                borders: cellBorder,
                shading: { fill: headFill },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: d,
                        bold: true,
                        size: 16,
                        font: 'Calibri',
                        color: 'FFFFFF',
                      }),
                    ],
                  }),
                ],
              }),
          ),
        ],
      });

      const dataRows = sec.rows.map((row) => {
        if (row.rowType === 'break') {
          const brFill = row.isSpecialActivity
            ? isJumat
              ? 'D1FAE5'
              : 'E0E7FF'
            : 'FEF3C7';
          return new TableRow({
            children: [
              makeCell([row.isSpecialActivity ? 'Kegiatan' : row.label], true, brFill),
              ...sec.days.map((d) => {
                const t = row.timeByDay.get(d);
                return makeCell(t ? [row.label, `(${t})`] : ['—'], true, brFill);
              }),
            ],
          });
        }

        const pNum = row.periodNumber!;
        return new TableRow({
          children: [
            makeCell([`Jam ${pNum}`], true, 'F8FAFC'),
            ...sec.days.map((d) => {
              const maxP = Number(timetable.dayPeriodCounts?.[d] ?? 0);
              if (pNum > maxP) return makeCell(['—']);
              const timeline = buildPeriodTimeLookup(d, timetable).get(pNum);
              if (timeline && !timeline.isTeachingSlot) {
                return makeCell(
                  [timeline.breakRule?.label ?? 'Kegiatan', timeline.timeLabel],
                  true,
                  'FEF3C7',
                );
              }
              const slot = timetable.slots.find(
                (s) => s.classId === cls.id && s.day === d && s.period === pNum,
              );
              if (!slot) return makeCell(['Kosong', timeline?.timeLabel ?? '']);
              return makeCell([
                slot.subjectNama,
                slot.teacherName,
                timeline?.timeLabel ?? '',
              ]);
            }),
          ],
        });
      });

      groupChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...dataRows],
        }),
      );
    }

    return {
      properties: {
        page: {
          size: { orientation: PageOrientation.LANDSCAPE },
          margin: { top: 600, bottom: 600, left: 600, right: 600 },
        },
      },
      children: [
        ...kopBlocks,
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: `JADWAL PELAJARAN KELAS ${cls.nama.toUpperCase()}`,
              bold: true,
              size: 24,
              font: 'Calibri',
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 100 },
          children: [
            new TextRun({
              text: `Wali Kelas: ${cls.waliKelas || '-'} · TA ${db.config.tahunAjaran} (${db.config.semester})`,
              size: 18,
              font: 'Calibri',
              color: '475569',
            }),
          ],
        }),
        ...groupChildren,
        new Paragraph({ spacing: { before: 220, after: 40 }, children: [] }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 55, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: 'Mengetahui,', size: 18, font: 'Calibri' })] }),
                    new Paragraph({ children: [new TextRun({ text: 'Kepala Sekolah', size: 18, font: 'Calibri' })] }),
                    new Paragraph({ spacing: { before: 420 }, children: [new TextRun({ text: db.config.kepalaSekolah || '-', bold: true, underline: {}, size: 18, font: 'Calibri' })] }),
                    new Paragraph({ children: [new TextRun({ text: `NIP. ${db.config.nipKepalaSekolah || '-'}`, size: 18, font: 'Calibri' })] }),
                  ],
                }),
                new TableCell({
                  width: { size: 45, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: formatTimetableTitikMangsa(timetable, db.config), size: 18, font: 'Calibri' })] }),
                    new Paragraph({ children: [new TextRun({ text: 'Waka Urusan Kurikulum', size: 18, font: 'Calibri' })] }),
                    new Paragraph({ spacing: { before: 420 }, children: [new TextRun({ text: db.config.wakaKurikulum || '-', bold: true, underline: {}, size: 18, font: 'Calibri' })] }),
                    new Paragraph({ children: [new TextRun({ text: `NIP. ${db.config.nipWakaKurikulum || '-'}`, size: 18, font: 'Calibri' })] }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    };
  });

  if (sections.length === 0) return;

  const doc = new Document({ sections });
  const blob = await Packer.toBlob(doc);
  const fname =
    options.mode === 'class' && targetClasses[0]
      ? `Jadwal_Kelas_${safeSlug(targetClasses[0].nama)}.docx`
      : `Jadwal_Semua_Kelas_${safeSlug(db.config.namaSekolah)}.docx`;
  downloadBlob(blob, fname);
}

export function exportTimetableExcel(
  timetable: SchoolTimetable,
  db: DatabaseState,
) {
  const wb = XLSX.utils.book_new();
  const orderedClasses = getScheduledClasses(db, timetable);
  const analysis = analyzeTimetable(timetable, db);

  // Sheet 1: Matrix per Hari (All scheduled classes side by side)
  const matrixRows: Array<Array<string | number>> = [
    [`JADWAL PELAJARAN ${db.config.namaSekolah.toUpperCase()}`],
    [`Tahun Ajaran ${db.config.tahunAjaran} · Semester ${db.config.semester} · ${orderedClasses.length} Kelas Dijadwalkan`],
    [`Titik Mangsa: ${formatTimetableTitikMangsa(timetable, db.config)} · Waka Kurikulum: ${db.config.wakaKurikulum || '-'}`],
    [],
    ['Hari', 'Pola Hari', 'Jam Ke', 'Waktu', ...orderedClasses.map((c) => `Kelas ${c.nama}`)],
  ];

  for (const day of timetable.days) {
    const timeline = buildDayTimeline(day, timetable);
    const groupLabel = getDayGroupLabel(day);
    for (const item of timeline) {
      if (item.kind === 'break') {
        matrixRows.push([
          day,
          groupLabel,
          item.periodNumber ? `Jam ${item.periodNumber}` : 'Jeda/Kegiatan',
          item.timeLabel,
          ...orderedClasses.map(() => item.breakRule?.label ?? 'Istirahat'),
        ]);
        continue;
      }
      const pNum = item.periodNumber!;
      matrixRows.push([
        day,
        groupLabel,
        `Jam ${pNum}`,
        item.timeLabel,
        ...orderedClasses.map((cls) => {
          const slot = timetable.slots.find(
            (s) => s.classId === cls.id && s.day === day && s.period === pNum,
          );
          return slot ? `${slot.subjectNama} (${slot.teacherName})` : '-';
        }),
      ]);
    }
  }
  const wsMatrix = XLSX.utils.aoa_to_sheet(matrixRows);
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'Jadwal Semua Kelas');

  // Sheet 2: Rekap Beban Mengajar Guru
  const teacherRows: Array<Array<string | number>> = [
    ['No', 'Nama Guru', 'NIP', 'Mata Pelajaran', 'Kelas Diampu', 'Target JP', 'Terjadwal JP', 'Hari Mengajar'],
    ...analysis.teacherWorkloads.map((t, idx) => [
      idx + 1,
      t.teacherName,
      t.teacherNip || '-',
      t.subjectNames.join(', '),
      t.classNames.join(', '),
      t.targetJp,
      t.scheduledJp,
      t.activeDays.join(', '),
    ]),
  ];
  const wsTeachers = XLSX.utils.aoa_to_sheet(teacherRows);
  XLSX.utils.book_append_sheet(wb, wsTeachers, 'Rekap Beban Guru');

  XLSX.writeFile(
    wb,
    `Jadwal_Pelajaran_${safeSlug(db.config.namaSekolah)}.xlsx`,
  );
}
