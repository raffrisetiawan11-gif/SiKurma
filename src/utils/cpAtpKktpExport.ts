import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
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
import type { CpAtpKktpPlan, SchoolConfig } from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from './calculations.ts';
import { COVER_ACCENT_PALETTES, resolveCoverImageSrc } from './cpAtpKktpData.ts';
import {
  buildDocxKopSuratBlocks,
  drawKopSuratPdf,
  isValidLogoDataUrl,
} from './kopSuratHelper.ts';

export type CpAtpKktpExportMode = 'all' | 'cover' | 'cp_atp' | 'kktp';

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
  return (raw || 'Perangkat_CP_ATP')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

async function resolveImageAsDataUrl(src: string): Promise<string> {
  if (!src) return '';
  if (src.startsWith('data:image/')) return src;
  try {
    const resp = await fetch(src);
    if (!resp.ok) return '';
    const blob = await resp.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

function getPdfImgType(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (/^data:image\/(jpeg|jpg)/i.test(dataUrl)) return 'JPEG';
  if (/^data:image\/webp/i.test(dataUrl)) return 'WEBP';
  return 'PNG';
}

function dataUrlToBytes(
  dataUrl: string,
): { bytes: Uint8Array; type: 'png' | 'jpg' } | null {
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const rawType = match[1].toLowerCase();
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return {
    bytes,
    type: rawType === 'png' ? 'png' : 'jpg',
  };
}

export async function exportCpAtpKktpPdf(
  plan: Omit<CpAtpKktpPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
  mode: CpAtpKktpExportMode = 'all',
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const palette = COVER_ACCENT_PALETTES[plan.cover.accentColor] ?? COVER_ACCENT_PALETTES.teal;

  let hasPrintedPage = false;

  // 1. COVER PERANGKAT GURU
  if (mode === 'all' || mode === 'cover') {
    hasPrintedPage = true;
    const [r, g, b] = palette.rgb;
    const [sr, sg, sb] = palette.softRgb;

    // Frame / Accent based on chosen theme
    if (plan.cover.theme === 'modern_split') {
      doc.setFillColor(r, g, b);
      doc.rect(0, 0, 14, pageHeight, 'F');
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(0.5);
      doc.rect(18, 10, pageWidth - 28, pageHeight - 20);
    } else if (plan.cover.theme === 'editorial_kanvas') {
      doc.setFillColor(r, g, b);
      doc.rect(0, 0, pageWidth, 42, 'F');
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(0.4);
      doc.rect(10, 48, pageWidth - 20, pageHeight - 58);
    } else {
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(1.2);
      doc.rect(10, 10, pageWidth - 20, pageHeight - 20);
      doc.setLineWidth(0.35);
      doc.rect(12.5, 12.5, pageWidth - 25, pageHeight - 25);
    }

    const leftLogo = plan.cover.showKopLogos && isValidLogoDataUrl(config.logoDinasDataUrl) ? config.logoDinasDataUrl : '';
    const rightLogo = plan.cover.showKopLogos && isValidLogoDataUrl(config.logoSekolahDataUrl) ? config.logoSekolahDataUrl : '';

    let curY = plan.cover.theme === 'editorial_kanvas' ? 14 : 20;
    const contentCenterX = plan.cover.theme === 'modern_split' ? (18 + pageWidth - 10) / 2 : pageWidth / 2;

    if (leftLogo) {
      try {
        doc.addImage(leftLogo, getPdfImgType(leftLogo), 20, curY - 2, 17, 17);
      } catch {
        // skip
      }
    }
    if (rightLogo) {
      try {
        doc.addImage(rightLogo, getPdfImgType(rightLogo), pageWidth - 37, curY - 2, 17, 17);
      } catch {
        // skip
      }
    }

    if (plan.cover.theme === 'editorial_kanvas') {
      doc.setTextColor(255, 255, 255);
    } else {
      doc.setTextColor(15, 23, 42);
    }

    if (plan.cover.namaInstansi) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(plan.cover.namaInstansi.toUpperCase(), contentCenterX, curY + 2, { align: 'center', maxWidth: 132 });
      curY += 7;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text((plan.cover.namaSekolah || config.namaSekolah).toUpperCase(), contentCenterX, curY + 2, { align: 'center', maxWidth: 132 });

    curY = Math.max(curY + 14, plan.cover.theme === 'editorial_kanvas' ? 58 : 46);

    // Title Banner
    doc.setFillColor(sr, sg, sb);
    doc.setDrawColor(r, g, b);
    doc.setLineWidth(0.5);
    doc.roundedRect(24, curY, pageWidth - 48, 30, 3, 3, 'FD');

    doc.setTextColor(r, g, b);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    const titleLines = doc.splitTextToSize(plan.cover.judulUtama.toUpperCase(), pageWidth - 60) as string[];
    let ty = curY + 10;
    for (const ln of titleLines.slice(0, 2)) {
      doc.text(ln, contentCenterX, ty, { align: 'center' });
      ty += 6.5;
    }
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(plan.cover.subJudul, contentCenterX, curY + 24, { align: 'center', maxWidth: pageWidth - 58 });

    curY += 38;

    // Cover Supporting Image
    const coverImgSrc = resolveCoverImageSrc(plan.cover);
    const coverImgData = await resolveImageAsDataUrl(coverImgSrc);
    if (coverImgData) {
      try {
        const props = doc.getImageProperties(coverImgData);
        const maxW = 104;
        const maxH = 74;
        const scale = Math.min(maxW / (props.width || 4), maxH / (props.height || 3));
        const dw = (props.width || 4) * scale;
        const dh = (props.height || 3) * scale;
        const dx = contentCenterX - dw / 2;
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.4);
        doc.roundedRect(dx - 2, curY - 2, dw + 4, dh + 4, 2, 2, 'S');
        doc.addImage(coverImgData, getPdfImgType(coverImgData), dx, curY, dw, dh);
        curY += dh + 10;
      } catch {
        curY += 12;
      }
    } else {
      curY += 16;
    }

    // Subject Badge & Metadata Table
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(plan.subjectNama.toUpperCase(), contentCenterX, curY, { align: 'center' });
    curY += 7;
    doc.setFontSize(11);
    doc.setTextColor(r, g, b);
    doc.text(
      `Kelas ${plan.tingkat} · ${plan.cover.fase} · ${plan.cover.semesterLabel}`,
      contentCenterX,
      curY,
      { align: 'center' },
    );
    curY += 8;

    autoTable(doc, {
      startY: curY,
      body: [
        ['Mata Pelajaran', plan.subjectNama],
        ['Kelas / Fase', `Kelas ${plan.tingkat} / ${plan.cover.fase}`],
        ['Tahun Ajaran', plan.cover.tahunAjaran],
        ['Guru Pengampu', plan.guruNama || '-'],
        ['NIP / NUPTK Guru', plan.guruNip || '-'],
        ['Kepala Sekolah', `${plan.cover.kepalaSekolah || '-'} ${plan.cover.nipKepalaSekolah ? `(NIP. ${plan.cover.nipKepalaSekolah})` : ''}`],
      ],
      margin: { left: 32, right: 32 },
      theme: 'grid',
      styles: {
        fontSize: 9.5,
        cellPadding: 2.6,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
      },
      columnStyles: {
        0: { cellWidth: 44, fontStyle: 'bold', fillColor: [248, 250, 252] },
      },
    });

    const footerY = pageHeight - 28;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    if (plan.cover.catatanCover) {
      doc.text(plan.cover.catatanCover, contentCenterX, footerY - 6, { align: 'center', maxWidth: pageWidth - 52 });
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(r, g, b);
    doc.text(
      `${plan.cover.namaSekolah || config.namaSekolah}${plan.cover.kota ? ` · ${plan.cover.kota}` : ''} · ${plan.cover.tahunAjaran}`,
      contentCenterX,
      footerY + 4,
      { align: 'center' },
    );
  }

  const drawHeader = (title: string, subtitle: string, startNewPage: boolean) => {
    if (startNewPage) doc.addPage();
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
    const leftX = marginX + 6;
    const rightX = pageWidth - marginX - 66;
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

  // 2. CP & DISTRIBUSI ATP + JP
  if (mode === 'all' || mode === 'cp_atp') {
    let curY = drawHeader(
      'CAPAIAN PEMBELAJARAN (CP) & DISTRIBUSI ALUR TUJUAN PEMBELAJARAN (ATP)',
      `${plan.referensiRegulasi} · Mata Pelajaran ${plan.subjectNama} · Kelas ${plan.tingkat}`,
      hasPrintedPage,
    );
    hasPrintedPage = true;

    autoTable(doc, {
      startY: curY,
      head: [['No', 'Elemen Capaian Pembelajaran (CP)', 'Deskripsi Capaian Pembelajaran Fase D']],
      body: plan.cpElemen.map((el, idx) => [String(idx + 1), el.nama, el.deskripsi]),
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], valign: 'top' },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 42, fontStyle: 'bold' },
      },
    });
    curY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? curY) + 5;

    const ganjilJp = plan.atpItems.filter((i) => i.semester === 'Ganjil').reduce((a, b) => a + b.alokasiJp, 0);
    const genapJp = plan.atpItems.filter((i) => i.semester === 'Genap').reduce((a, b) => a + b.alokasiJp, 0);

    const atpRows = plan.atpItems.map((it, idx) => [
      String(idx + 1),
      it.semester,
      it.kodeTp,
      it.elemenCp,
      it.tujuanPembelajaran,
      it.materiPokok,
      `${it.alokasiJp} JP`,
      it.profilLulusan,
    ]);
    atpRows.push([
      '',
      'TOTAL',
      '',
      '',
      `Total Jam Pelajaran: Sem. Ganjil (${ganjilJp} JP) + Sem. Genap (${genapJp} JP)`,
      '',
      `${ganjilJp + genapJp} JP`,
      '',
    ]);

    autoTable(doc, {
      startY: curY,
      head: [['No', 'Sem', 'Kode TP', 'Elemen CP', 'Tujuan Pembelajaran (ATP)', 'Materi Pokok', 'JP', 'Profil Lulusan']],
      body: atpRows,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42], valign: 'top' },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 13, halign: 'center' },
        2: { cellWidth: 17, fontStyle: 'bold' },
        3: { cellWidth: 26 },
        5: { cellWidth: 28 },
        6: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
        7: { cellWidth: 26 },
      },
    });
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? curY;
    drawSignatures(finalY);
  }

  // 3. KKTP
  if (mode === 'all' || mode === 'kktp') {
    let curY = drawHeader(
      'PENENTUAN KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)',
      `Pendekatan Utama: ${
        plan.kktpMethod === 'rubrik_4_level'
          ? 'Rubrik Penilaian 4 Level'
          : plan.kktpMethod === 'deskripsi_kriteria'
            ? 'Deskripsi Kriteria Ketercapaian'
            : 'Interval Nilai Kuantitatif'
      } · Ambang Ketuntasan: ${plan.kktpThreshold}`,
      hasPrintedPage,
    );
    hasPrintedPage = true;

    autoTable(doc, {
      startY: curY,
      head: [['Interval Nilai', 'Predikat / Kriteria', 'Status Ketuntasan', 'Tindak Lanjut (Remedial / Pengayaan)']],
      body: plan.kktpIntervals.map((band) => [
        band.rentang,
        band.predikat,
        band.tuntas ? 'Tuntas' : 'Belum Tuntas',
        band.tindakLanjut,
      ]),
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], valign: 'top' },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 38, fontStyle: 'bold' },
        2: { cellWidth: 26, halign: 'center' },
      },
    });

    curY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? curY) + 5;

    if (plan.kktpMethod === 'rubrik_4_level') {
      autoTable(doc, {
        startY: curY,
        head: [['Kode TP', 'Tujuan Pembelajaran', 'Perlu Bimbingan', 'Cukup', 'Baik (Tuntas)', 'Sangat Baik']],
        body: plan.atpItems.map((it) => [
          it.kodeTp,
          it.tujuanPembelajaran,
          it.rubrikPerluBimbingan,
          it.rubrikCukup,
          it.rubrikBaik,
          it.rubrikSangatBaik,
        ]),
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        styles: { fontSize: 7.2, cellPadding: 1.6, textColor: [15, 23, 42], valign: 'top' },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: { 0: { cellWidth: 16, fontStyle: 'bold' }, 1: { cellWidth: 36 } },
      });
    } else {
      autoTable(doc, {
        startY: curY,
        head: [['No', 'Kode TP', 'Sem', 'Materi Pokok', 'Indikator / Deskripsi Kriteria Ketercapaian (KKTP)']],
        body: plan.atpItems.map((it, idx) => [
          String(idx + 1),
          it.kodeTp,
          it.semester,
          it.materiPokok,
          it.kktpIndikator,
        ]),
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        styles: { fontSize: 7.8, cellPadding: 2, textColor: [15, 23, 42], valign: 'top' },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 9, halign: 'center' },
          1: { cellWidth: 18, fontStyle: 'bold' },
          2: { cellWidth: 15, halign: 'center' },
          3: { cellWidth: 36 },
        },
      });
    }
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? curY;
    drawSignatures(finalY);
  }

  doc.save(
    `CP_ATP_KKTP_${safeSlug(plan.subjectNama)}_Kls${plan.tingkat}_${safeSlug(plan.tahunAjaran)}.pdf`,
  );
}

function makeDocxCell(
  text: string,
  options?: {
    bold?: boolean;
    fill?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    size?: number;
  },
): TableCell {
  return new TableCell({
    ...(options?.fill ? { shading: { fill: options.fill } } : {}),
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
              size: options?.size ?? 18,
              font: 'Calibri',
            }),
          ],
        }),
    ),
  });
}

export async function exportCpAtpKktpDocx(
  plan: Omit<CpAtpKktpPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
): Promise<void> {
  const palette = COVER_ACCENT_PALETTES[plan.cover.accentColor] ?? COVER_ACCENT_PALETTES.teal;
  const accentNoHash = palette.primaryHex.replace('#', '');
  const coverSrc = resolveCoverImageSrc(plan.cover);
  const coverDataUrl = await resolveImageAsDataUrl(coverSrc);
  const coverBytes = coverDataUrl ? dataUrlToBytes(coverDataUrl) : null;

  const coverChildren: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 40 },
      children: [
        new TextRun({
          text: plan.cover.namaInstansi.toUpperCase(),
          bold: true,
          size: 22,
          font: 'Calibri',
          color: '334155',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: (plan.cover.namaSekolah || config.namaSekolah).toUpperCase(),
          bold: true,
          size: 28,
          font: 'Calibri',
          color: accentNoHash,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 80 },
      children: [
        new TextRun({
          text: plan.cover.judulUtama.toUpperCase(),
          bold: true,
          size: 32,
          font: 'Calibri',
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [
        new TextRun({
          text: plan.cover.subJudul,
          size: 20,
          font: 'Calibri',
          color: '475569',
        }),
      ],
    }),
  ];

  if (coverBytes) {
    coverChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 240 },
        children: [
          new ImageRun({
            type: coverBytes.type,
            data: coverBytes.bytes,
            transformation: { width: 320, height: 220 },
          }),
        ],
      }),
    );
  }

  coverChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 100, after: 60 },
      children: [
        new TextRun({
          text: plan.subjectNama.toUpperCase(),
          bold: true,
          size: 30,
          font: 'Calibri',
          color: accentNoHash,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `Kelas ${plan.tingkat} · ${plan.cover.fase} · ${plan.cover.semesterLabel}`,
          bold: true,
          size: 22,
          font: 'Calibri',
          color: '334155',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ children: [makeDocxCell('Mata Pelajaran', { bold: true, fill: 'F8FAFC' }), makeDocxCell(plan.subjectNama)] }),
        new TableRow({ children: [makeDocxCell('Kelas / Fase', { bold: true, fill: 'F8FAFC' }), makeDocxCell(`Kelas ${plan.tingkat} / ${plan.cover.fase}`)] }),
        new TableRow({ children: [makeDocxCell('Tahun Ajaran', { bold: true, fill: 'F8FAFC' }), makeDocxCell(plan.cover.tahunAjaran)] }),
        new TableRow({ children: [makeDocxCell('Guru Pengampu', { bold: true, fill: 'F8FAFC' }), makeDocxCell(`${plan.guruNama || '-'} (${formatNipLabel(plan.guruNip)})`)] }),
        new TableRow({ children: [makeDocxCell('Kepala Sekolah', { bold: true, fill: 'F8FAFC' }), makeDocxCell(`${plan.cover.kepalaSekolah || '-'} (${formatNipLabel(plan.cover.nipKepalaSekolah)})`)] }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 280 },
      children: [
        new TextRun({
          text: `${plan.cover.namaSekolah || config.namaSekolah} · ${plan.cover.tahunAjaran}`,
          bold: true,
          size: 20,
          font: 'Calibri',
          color: accentNoHash,
        }),
      ],
    }),
  );

  const kopBlocks = await buildDocxKopSuratBlocks(config, {
    extraLine: `${plan.subjectNama} · Kelas ${plan.tingkat} (${plan.fase}) · Tahun Ajaran ${plan.tahunAjaran}`,
  });

  const cpTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeDocxCell('No', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Elemen CP', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Deskripsi Capaian Pembelajaran', { bold: true, fill: 'F1F5F9' }),
        ],
      }),
      ...plan.cpElemen.map((el, i) =>
        new TableRow({
          children: [
            makeDocxCell(String(i + 1), { align: AlignmentType.CENTER }),
            makeDocxCell(el.nama, { bold: true }),
            makeDocxCell(el.deskripsi),
          ],
        }),
      ),
    ],
  });

  const atpTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeDocxCell('No', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Sem.', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Kode TP', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Elemen CP', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Tujuan Pembelajaran (ATP)', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Materi Pokok', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('JP', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Profil Lulusan', { bold: true, fill: 'F1F5F9' }),
        ],
      }),
      ...plan.atpItems.map((it, i) =>
        new TableRow({
          children: [
            makeDocxCell(String(i + 1), { align: AlignmentType.CENTER }),
            makeDocxCell(it.semester, { align: AlignmentType.CENTER }),
            makeDocxCell(it.kodeTp, { bold: true }),
            makeDocxCell(it.elemenCp),
            makeDocxCell(it.tujuanPembelajaran),
            makeDocxCell(it.materiPokok),
            makeDocxCell(String(it.alokasiJp), { bold: true, align: AlignmentType.CENTER }),
            makeDocxCell(it.profilLulusan),
          ],
        }),
      ),
    ],
  });

  const intervalTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeDocxCell('Interval Nilai', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Predikat', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Ketuntasan', { bold: true, fill: 'F1F5F9', align: AlignmentType.CENTER }),
          makeDocxCell('Tindak Lanjut', { bold: true, fill: 'F1F5F9' }),
        ],
      }),
      ...plan.kktpIntervals.map((b) =>
        new TableRow({
          children: [
            makeDocxCell(b.rentang, { bold: true, align: AlignmentType.CENTER }),
            makeDocxCell(b.predikat, { bold: true }),
            makeDocxCell(b.tuntas ? 'Tuntas' : 'Belum Tuntas', { align: AlignmentType.CENTER }),
            makeDocxCell(b.tindakLanjut),
          ],
        }),
      ),
    ],
  });

  const kktpTpTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeDocxCell('Kode TP', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Tujuan Pembelajaran', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Indikator KKTP', { bold: true, fill: 'F1F5F9' }),
          makeDocxCell('Rubrik Baik (Tuntas)', { bold: true, fill: 'F1F5F9' }),
        ],
      }),
      ...plan.atpItems.map((it) =>
        new TableRow({
          children: [
            makeDocxCell(it.kodeTp, { bold: true }),
            makeDocxCell(it.tujuanPembelajaran),
            makeDocxCell(it.kktpIndikator),
            makeDocxCell(it.rubrikBaik),
          ],
        }),
      ),
    ],
  });

  const docxDoc = new Document({
    sections: [
      {
        properties: { page: { size: { orientation: PageOrientation.PORTRAIT } } },
        children: coverChildren,
      },
      {
        properties: { page: { size: { orientation: PageOrientation.PORTRAIT } } },
        children: [
          ...kopBlocks,
          new Paragraph({
            spacing: { before: 80, after: 80 },
            children: [
              new TextRun({
                text: `1. CAPAIAN PEMBELAJARAN (CP) — ${plan.subjectNama.toUpperCase()} (${plan.fase})`,
                bold: true,
                size: 22,
                font: 'Calibri',
              }),
            ],
          }),
          cpTable,
          new Paragraph({
            spacing: { before: 180, after: 80 },
            children: [
              new TextRun({
                text: `2. DISTRIBUSI ALUR TUJUAN PEMBELAJARAN (ATP) & ALOKASI JP`,
                bold: true,
                size: 22,
                font: 'Calibri',
              }),
            ],
          }),
          atpTable,
          new Paragraph({
            pageBreakBefore: true,
            spacing: { before: 80, after: 80 },
            children: [
              new TextRun({
                text: `3. PENENTUAN KKTP (AMBANG KETUNTASAN: ${plan.kktpThreshold})`,
                bold: true,
                size: 22,
                font: 'Calibri',
              }),
            ],
          }),
          intervalTable,
          new Paragraph({ text: '' }),
          kktpTpTable,
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(docxDoc);
  downloadBlob(
    blob,
    `CP_ATP_KKTP_${safeSlug(plan.subjectNama)}_Kls${plan.tingkat}_${safeSlug(plan.tahunAjaran)}.docx`,
  );
}

export function exportCpAtpKktpExcel(
  plan: Omit<CpAtpKktpPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
): void {
  const wb = XLSX.utils.book_new();

  const cpRows: Array<Array<string | number>> = [
    [config.namaSekolah],
    [`CAPAIAN PEMBELAJARAN — ${plan.subjectNama} KELAS ${plan.tingkat} (${plan.fase})`],
    [plan.referensiRegulasi],
    [],
    ['No', 'Elemen CP', 'Deskripsi Capaian Pembelajaran'],
    ...plan.cpElemen.map((el, i) => [i + 1, el.nama, el.deskripsi]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cpRows), 'Capaian Pembelajaran');

  const atpRows: Array<Array<string | number>> = [
    [config.namaSekolah],
    [`DISTRIBUSI ATP & ALOKASI JP — ${plan.subjectNama} KELAS ${plan.tingkat} (${plan.tahunAjaran})`],
    [],
    ['No', 'Semester', 'Kode TP', 'Elemen CP', 'Materi Pokok', 'Tujuan Pembelajaran', 'Alokasi JP', 'Profil Lulusan'],
    ...plan.atpItems.map((it, i) => [
      i + 1,
      it.semester,
      it.kodeTp,
      it.elemenCp,
      it.materiPokok,
      it.tujuanPembelajaran,
      it.alokasiJp,
      it.profilLulusan,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(atpRows), 'Distribusi ATP & JP');

  const kktpRows: Array<Array<string | number>> = [
    [config.namaSekolah],
    [`PENENTUAN KKTP — ${plan.subjectNama} (Ambang Ketuntasan: ${plan.kktpThreshold})`],
    [],
    ['Interval Nilai', 'Predikat', 'Ketuntasan', 'Tindak Lanjut'],
    ...plan.kktpIntervals.map((b) => [
      b.rentang,
      b.predikat,
      b.tuntas ? 'Tuntas' : 'Belum Tuntas',
      b.tindakLanjut,
    ]),
    [],
    ['Kode TP', 'Materi Pokok', 'Indikator KKTP', 'Perlu Bimbingan', 'Cukup', 'Baik (Tuntas)', 'Sangat Baik'],
    ...plan.atpItems.map((it) => [
      it.kodeTp,
      it.materiPokok,
      it.kktpIndikator,
      it.rubrikPerluBimbingan,
      it.rubrikCukup,
      it.rubrikBaik,
      it.rubrikSangatBaik,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(kktpRows), 'Penentuan KKTP');

  XLSX.writeFile(
    wb,
    `CP_ATP_KKTP_${safeSlug(plan.subjectNama)}_Kls${plan.tingkat}_${safeSlug(plan.tahunAjaran)}.xlsx`,
  );
}
