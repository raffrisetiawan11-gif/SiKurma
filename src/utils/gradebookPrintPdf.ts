import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AssessmentColumn,
  Classroom,
  SchoolConfig,
  Student,
  Subject,
} from '../types/curriculum.ts';
import {
  formatNipLabel,
  formatPrintDateDMY,
  type StudentSubjectSummary,
} from './calculations.ts';
import { drawKopSuratPdf } from './kopSuratHelper.ts';

interface ExportGradebookPdfParams {
  config: SchoolConfig;
  classroom: Classroom;
  subject: Subject;
  orderedCols: AssessmentColumn[];
  rows: Array<{
    student: Student;
    summary: StudentSubjectSummary;
    draftRow: Record<string, string>;
  }>;
  hasKatrol: boolean;
  showDeskripsi: boolean;
}

export function exportGradebookPDF({
  config,
  classroom,
  subject,
  orderedCols,
  rows,
  hasKatrol,
  showDeskripsi,
}: ExportGradebookPdfParams): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  // Header & Kop Surat
  let y = drawKopSuratPdf(doc, config, {
    marginX,
    topY: 7,
    compact: true,
    extraLine: `Tahun Ajaran ${config.tahunAjaran} · Semester ${config.semester}`,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    'DAFTAR NILAI FORMATIF & SUMATIF KURIKULUM MERDEKA',
    pageWidth / 2,
    y,
    { align: 'center' },
  );
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Kelas: ${classroom.nama} (${classroom.fase}) · Mapel: ${subject.nama} · Guru: ${subject.guruPengampu} (${formatNipLabel(subject.nipGuru)}) · KKTP: ${subject.kktp} · Bobot: F ${subject.bobotFormatif}% / LM ${subject.bobotSumatifLM}% / PTS ${subject.bobotSumatifTengah ?? 0}% / SAS ${subject.bobotSumatifAkhir}%`,
    marginX,
    y,
  );
  y += 3;

  // Table Headers
  const headRow = [
    'No',
    'NIS',
    'Nama Siswa',
    ...orderedCols.map((c) => c.nama),
    'Rata F',
    'Rata S',
    'Murni',
    ...(hasKatrol ? ['Katrol'] : []),
    'Akhir',
    'Status KKTP',
    ...(showDeskripsi ? ['Deskripsi Capaian Kompetensi'] : []),
  ];

  // Table Body
  const bodyRows = rows.map(({ student, summary, draftRow }, idx) => {
    const sumatifParts = [
      summary.avgSumatifLM,
      (subject.bobotSumatifTengah ?? 0) > 0
        ? summary.avgSumatifTengah
        : null,
      summary.avgSumatifAkhir,
    ].filter((v): v is number => v !== null);
    const avgSumatifCombined =
      sumatifParts.length > 0
        ? Math.round(
            (sumatifParts.reduce((a, b) => a + b, 0) / sumatifParts.length) *
              10,
          ) / 10
        : null;

    const statusText =
      summary.tuntasKKTP === null
        ? 'Belum dinilai'
        : summary.tuntasKKTP
          ? 'Tuntas'
          : 'Perlu Bimbingan';

    return [
      String(student.noAbsen ?? idx + 1),
      student.nis || '-',
      student.nama,
      ...orderedCols.map((col) => draftRow[col.id] || '-'),
      summary.avgFormatif !== null ? summary.avgFormatif.toFixed(1) : '-',
      avgSumatifCombined !== null ? avgSumatifCombined.toFixed(1) : '-',
      summary.nilaiMurni !== null ? summary.nilaiMurni.toFixed(1) : '-',
      ...(hasKatrol
        ? [summary.katrolScore !== null ? summary.katrolScore.toFixed(1) : '-']
        : []),
      summary.nilaiAkhir !== null ? summary.nilaiAkhir.toFixed(1) : '-',
      statusText,
      ...(showDeskripsi ? [summary.deskripsiCapaian || '-'] : []),
    ];
  });

  const colCount = headRow.length;
  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right'; cellWidth?: number }> = {
    0: { halign: 'center', cellWidth: 8 },
    1: { halign: 'center', cellWidth: 16 },
    2: { halign: 'left', cellWidth: showDeskripsi ? 38 : 46 },
  };
  for (let i = 3; i < colCount; i++) {
    if (showDeskripsi && i === colCount - 1) {
      columnStyles[i] = { halign: 'left', cellWidth: 52 };
    } else if (
      (showDeskripsi && i === colCount - 2) ||
      (!showDeskripsi && i === colCount - 1)
    ) {
      columnStyles[i] = { halign: 'center', cellWidth: 22 };
    } else {
      columnStyles[i] = { halign: 'right' };
    }
  }

  autoTable(doc, {
    startY: y,
    head: [headRow],
    body: bodyRows,
    margin: { left: marginX, right: marginX, bottom: 14 },
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.6,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles,
  });

  const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } })
    .lastAutoTable;
  let sigY = (lastTable?.finalY ?? 40) + 10;
  if (sigY + 34 > pageHeight - 10) {
    doc.addPage();
    sigY = 20;
  }

  const leftX = marginX + 12;
  const rightX = pageWidth - marginX - 75;
  const placeDate = `${config.kota ? `${config.kota}, ` : ''}${formatPrintDateDMY()}`;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Mengetahui,', leftX, sigY);
  doc.text('Kepala Sekolah', leftX, sigY + 4.5);
  doc.text(placeDate, rightX, sigY);
  doc.text(`Guru Mata Pelajaran ${subject.nama}`, rightX, sigY + 4.5);

  const nameY = sigY + 22;
  doc.setFont('helvetica', 'bold');
  doc.text(config.kepalaSekolah || '-', leftX, nameY);
  doc.text(subject.guruPengampu || '-', rightX, nameY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(formatNipLabel(config.nipKepalaSekolah), leftX, nameY + 4.2);
  doc.text(formatNipLabel(subject.nipGuru), rightX, nameY + 4.2);

  const safeClass = classroom.nama.replace(/\s+/g, '_');
  const safeSub = subject.kode.replace(/\s+/g, '_');
  doc.save(`Daftar_Nilai_${safeClass}_${safeSub}.pdf`);
}
