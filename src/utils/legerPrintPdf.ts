import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Classroom,
  SchoolConfig,
  Student,
  Subject,
} from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from './calculations.ts';
import { drawKopSuratPdf } from './kopSuratHelper.ts';

interface LegerPdfRow {
  student: Student;
  subjectScores: Record<
    string,
    {
      nilaiDitampilkan: number | null;
      nilaiMurni: number | null;
      katrolScore: number | null;
      tuntas: boolean | null;
    }
  >;
  jumlahNilai: number;
  jumlahMapelDinilai: number;
  rataRata: number | null;
  jumlahTuntas: number;
  peringkat: number | null;
}

interface ExportLegerPdfParams {
  config: SchoolConfig;
  classroom: Classroom;
  subjects: Subject[];
  rows: LegerPdfRow[];
  scoreMode: 'akhir' | 'murni' | 'pts';
  sortMode: 'absen' | 'rata_desc' | 'nama_asc';
}

export function exportLegerPDF({
  config,
  classroom,
  subjects,
  rows,
  scoreMode,
  sortMode,
}: ExportLegerPdfParams): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;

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
    scoreMode === 'pts'
      ? 'LEGER REKAPITULASI NILAI TENGAH SEMESTER (PTS / STS)'
      : 'LEGER REKAPITULASI NILAI KURIKULUM MERDEKA',
    pageWidth / 2,
    y,
    { align: 'center' },
  );
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Kelas: ${classroom.nama} (${classroom.fase}) · Wali Kelas: ${classroom.waliKelas}${classroom.nipWaliKelas ? ` (${formatNipLabel(classroom.nipWaliKelas)})` : ''}`,
    marginX,
    y,
  );
  y += 3;

  const headRow = [
    'No',
    'NIS',
    'Nama Siswa',
    'L/P',
    ...subjects.map((s) => s.kode || s.nama.slice(0, 6)),
    'Jml',
    'Rata2',
    'Tuntas',
    'Rank',
  ];

  const bodyRows = rows.map((row, idx) => [
    String(sortMode === 'absen' ? (row.student.noAbsen ?? idx + 1) : idx + 1),
    row.student.nis || '-',
    row.student.nama,
    row.student.jenisKelamin,
    ...subjects.map((s) => {
      const val = row.subjectScores[s.id]?.nilaiDitampilkan ?? null;
      return val !== null ? val.toFixed(1) : '-';
    }),
    row.jumlahMapelDinilai > 0 ? row.jumlahNilai.toFixed(1) : '-',
    row.rataRata !== null ? row.rataRata.toFixed(2) : '-',
    `${row.jumlahTuntas}/${subjects.length}`,
    row.peringkat !== null ? `#${row.peringkat}` : '-',
  ]);

  autoTable(doc, {
    startY: y,
    head: [headRow],
    body: bodyRows,
    margin: { left: marginX, right: marginX, bottom: 14 },
    theme: 'grid',
    styles: {
      fontSize: 7,
      cellPadding: 1.4,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'left', cellWidth: 38 },
      3: { halign: 'center', cellWidth: 8 },
    },
  });

  const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } })
    .lastAutoTable;
  let sigY = (lastTable?.finalY ?? 40) + 10;
  if (sigY + 34 > pageHeight - 10) {
    doc.addPage();
    sigY = 20;
  }

  const col1X = marginX + 10;
  const col2X = pageWidth / 2 - 25;
  const col3X = pageWidth - marginX - 65;
  const placeDate = `${config.kota ? `${config.kota}, ` : ''}${formatPrintDateDMY()}`;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Mengetahui,', col1X, sigY);
  doc.text('Kepala Sekolah', col1X, sigY + 4.5);
  doc.text('Mengetahui,', col2X, sigY);
  doc.text('Waka Urusan Kurikulum', col2X, sigY + 4.5);
  doc.text(placeDate, col3X, sigY);
  doc.text(`Wali Kelas ${classroom.nama}`, col3X, sigY + 4.5);

  const nameY = sigY + 21;
  doc.setFont('helvetica', 'bold');
  doc.text(config.kepalaSekolah || '-', col1X, nameY);
  doc.text(config.wakaKurikulum || '-', col2X, nameY);
  doc.text(classroom.waliKelas || '-', col3X, nameY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(formatNipLabel(config.nipKepalaSekolah), col1X, nameY + 4.2);
  doc.text(formatNipLabel(config.nipWakaKurikulum), col2X, nameY + 4.2);
  doc.text(formatNipLabel(classroom.nipWaliKelas), col3X, nameY + 4.2);

  const safeClass = classroom.nama.replace(/\s+/g, '_');
  doc.save(`Leger_Kelas_${safeClass}.pdf`);
}
