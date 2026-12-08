import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Classroom,
  SchoolConfig,
  Subject,
  TeacherJournalEntry,
} from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from './calculations.ts';

interface ExportJournalPdfParams {
  config: SchoolConfig;
  journals: TeacherJournalEntry[];
  classes: Classroom[];
  subjects: Subject[];
  filterClassId: string;
  filterSubjectId: string;
  filterMonth: string;
  signerName: string;
  signerNip: string;
}

function formatDateDMY(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatMonthIndo(yyyyMm: string): string {
  if (!/^\d{4}-\d{2}$/.test(yyyyMm)) return yyyyMm;
  const [y, m] = yyyyMm.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

export function exportJournalPDF({
  config,
  journals,
  classes,
  subjects,
  filterClassId,
  filterSubjectId,
  filterMonth,
  signerName,
  signerNip,
}: ExportJournalPdfParams): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const classLabel =
    filterClassId === 'ALL'
      ? 'Semua Kelas'
      : `Kelas ${classMap.get(filterClassId)?.nama ?? '-'}`;
  const subjectLabel =
    filterSubjectId === 'ALL'
      ? 'Semua Mata Pelajaran'
      : subjectMap.get(filterSubjectId)?.nama ?? '-';
  const monthLabel = filterMonth ? ` · Periode: ${formatMonthIndo(filterMonth)}` : '';

  // Kop Surat Sekolah
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('PEMERINTAH KABUPATEN / DINAS PENDIDIKAN', pageWidth / 2, 11, {
    align: 'center',
  });
  doc.setFontSize(13);
  doc.text(config.namaSekolah.toUpperCase(), pageWidth / 2, 16.5, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `${config.npsn ? `NPSN: ${config.npsn} · ` : ''}${config.kota || 'Indonesia'} · Tahun Ajaran ${config.tahunAjaran} · Semester ${config.semester}`,
    pageWidth / 2,
    21,
    { align: 'center' },
  );

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(marginX, 23.2, pageWidth - marginX, 23.2);
  doc.setLineWidth(0.25);
  doc.line(marginX, 24.2, pageWidth - marginX, 24.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    filterMonth
      ? `LAPORAN JURNAL HARIAN MENGAJAR BULANAN (${formatMonthIndo(filterMonth).toUpperCase()})`
      : 'LAPORAN JURNAL HARIAN MENGAJAR GURU',
    pageWidth / 2,
    29.5,
    { align: 'center' },
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Kelas: ${classLabel} · Mata Pelajaran: ${subjectLabel}${monthLabel} · Guru: ${signerName}${signerNip ? ` (${formatNipLabel(signerNip)})` : ''}`,
    marginX,
    34.5,
  );

  const headRow = [
    'No',
    'Tanggal & Jam',
    'Kelas & Mapel',
    'Materi & Tujuan Pembelajaran (TP)',
    'Kegiatan Pembelajaran',
    'Siswa Tidak Masuk',
    'Kendala & Refleksi',
    'Foto',
  ];

  const bodyRows = journals.map((entry, idx) => {
    const clsName = classMap.get(entry.classId)?.nama ?? '-';
    const subName = subjectMap.get(entry.subjectId)?.nama ?? '-';
    const absText =
      entry.absentStudents.length === 0
        ? 'Nihil (Hadir semua)'
        : entry.absentStudents
            .map(
              (stu) =>
                `${stu.noAbsen ? `${stu.noAbsen}. ` : ''}${stu.nama} (${stu.status})`,
            )
            .join('\n');

    const kendalaParts: string[] = [];
    if (entry.catatanKendala?.trim()) {
      kendalaParts.push(`Kendala: ${entry.catatanKendala.trim()}`);
    }
    if (entry.refleksiTindakLanjut?.trim()) {
      kendalaParts.push(`Refleksi: ${entry.refleksiTindakLanjut.trim()}`);
    }

    return [
      String(idx + 1),
      `${formatDateDMY(entry.tanggal)}${entry.jamKe ? `\nJam ke-${entry.jamKe}` : ''}`,
      `Kls ${clsName}\n${subName}\n(${entry.guruNama})`,
      `${entry.materi}\nTP: ${entry.tp}`,
      entry.kegiatanPembelajaran,
      absText,
      kendalaParts.length > 0 ? kendalaParts.join('\n\n') : '-',
      entry.fotoDataUrl ? '' : '-',
    ];
  });

  autoTable(doc, {
    startY: 37,
    head: [headRow],
    body: bodyRows,
    margin: { left: marginX, right: marginX, bottom: 14 },
    theme: 'grid',
    styles: {
      fontSize: 7.2,
      cellPadding: 1.7,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
      valign: 'top',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.3,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'left', cellWidth: 23 },
      2: { halign: 'left', cellWidth: 29 },
      3: { halign: 'left', cellWidth: 50 },
      4: { halign: 'left', cellWidth: 62 },
      5: { halign: 'left', cellWidth: 37 },
      6: { halign: 'left', cellWidth: 42 },
      7: { halign: 'center', cellWidth: 22 },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const entry = journals[data.row.index];
        if (entry?.fotoDataUrl) {
          data.cell.styles.minCellHeight = 18;
        }
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 7) {
        const entry = journals[data.row.index];
        if (entry?.fotoDataUrl) {
          try {
            const imgType = entry.fotoDataUrl.startsWith('data:image/png')
              ? 'PNG'
              : entry.fotoDataUrl.startsWith('data:image/webp')
                ? 'WEBP'
                : 'JPEG';
            const pad = 1.4;
            const availW = data.cell.width - pad * 2;
            const availH = data.cell.height - pad * 2;
            const drawW = Math.min(18, availW);
            const drawH = Math.min(14, availH);
            const offsetX = data.cell.x + (data.cell.width - drawW) / 2;
            const offsetY = data.cell.y + pad;
            doc.addImage(
              entry.fotoDataUrl,
              imgType,
              offsetX,
              offsetY,
              drawW,
              drawH,
            );
          } catch {
            // Skip invalid image safely
          }
        }
      }
    },
  });

  const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } })
    .lastAutoTable;
  let sigY = (lastTable?.finalY ?? 45) + 9;
  if (sigY + 34 > pageHeight - 10) {
    doc.addPage();
    sigY = 20;
  }

  const leftX = marginX + 14;
  const rightX = pageWidth - marginX - 75;
  const placeDate = `${config.kota ? `${config.kota}, ` : ''}${formatPrintDateDMY()}`;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Mengetahui,', leftX, sigY);
  doc.text('Kepala Sekolah', leftX, sigY + 4.5);
  doc.text(placeDate, rightX, sigY);
  doc.text('Guru Mata Pelajaran', rightX, sigY + 4.5);

  const nameY = sigY + 22;
  doc.setFont('helvetica', 'bold');
  doc.text(config.kepalaSekolah || '-', leftX, nameY);
  doc.text(signerName || '-', rightX, nameY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(formatNipLabel(config.nipKepalaSekolah), leftX, nameY + 4.2);
  doc.text(formatNipLabel(signerNip), rightX, nameY + 4.2);

  const fileSlug = filterMonth || new Date().toISOString().slice(0, 10);
  doc.save(`Laporan_Jurnal_Mengajar_${fileSlug}.pdf`);
}
