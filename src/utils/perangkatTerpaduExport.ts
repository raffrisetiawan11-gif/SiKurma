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
import type { SchoolConfig, SemesterWeekConfig } from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from './calculations.ts';
import { COVER_ACCENT_PALETTES, resolveCoverImageSrc } from './cpAtpKktpData.ts';
import {
  buildDocxKopSuratBlocks,
  drawKopSuratPdf,
  isValidLogoDataUrl,
} from './kopSuratHelper.ts';
import type { UnifiedPerangkatDraft } from './perangkatTerpaduData.ts';
import {
  computeSemesterWeekStats,
  getItemScheduledJp,
  getSemesterWeekColumns,
} from './protaPromesData.ts';

export type PerangkatTerpaduExportMode =
  | 'all'
  | 'cover'
  | 'cp_atp'
  | 'pekan'
  | 'prota'
  | 'promes_ganjil'
  | 'promes_genap'
  | 'kktp';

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
  return (raw || 'Perangkat_Terpadu')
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

function methodLabel(method: UnifiedPerangkatDraft['kktpMethod']): string {
  if (method === 'rubrik_4_level') return 'Rubrik 4 Level';
  if (method === 'deskripsi_kriteria') return 'Deskripsi Kriteria';
  return 'Interval Nilai';
}

function getDocxBorders() {
  const b = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  return { top: b, bottom: b, left: b, right: b };
}

function makeDocxCell(
  text: string,
  options?: {
    bold?: boolean;
    fill?: string;
    color?: string;
    size?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    colSpan?: number;
    widthPct?: number;
  },
): TableCell {
  return new TableCell({
    columnSpan: options?.colSpan,
    width: options?.widthPct
      ? { size: options.widthPct, type: WidthType.PERCENTAGE }
      : undefined,
    shading: options?.fill ? { fill: options.fill } : undefined,
    borders: getDocxBorders(),
    margins: { top: 70, bottom: 70, left: 90, right: 90 },
    children: [
      new Paragraph({
        alignment: options?.align ?? AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text: text || '',
            bold: options?.bold ?? false,
            color: options?.color ?? '0F172A',
            size: options?.size ?? 17,
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function buildDocxSignatureTable(
  draft: UnifiedPerangkatDraft,
  config: SchoolConfig,
): Table {
  const placeDate = `${config.kota ? `${config.kota}, ` : ''}${formatPrintDateDMY()}`;
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = { top: none, bottom: none, left: none, right: none };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: none,
      bottom: none,
      left: none,
      right: none,
      insideHorizontal: none,
      insideVertical: none,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders,
            children: [
              new Paragraph({ text: 'Mengetahui,' }),
              new Paragraph({ text: 'Kepala Sekolah' }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: draft.cover.kepalaSekolah || config.kepalaSekolah || '-',
                    bold: true,
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: formatNipLabel(draft.cover.nipKepalaSekolah || config.nipKepalaSekolah),
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders,
            children: [
              new Paragraph({ text: placeDate }),
              new Paragraph({ text: 'Guru Mata Pelajaran' }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: draft.guruNama || '-',
                    bold: true,
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: formatNipLabel(draft.guruNip),
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

// =============================================================================
// 1. UNIFIED PDF EXPORT (Mixed Portrait + Landscape A4)
// =============================================================================

export async function exportPerangkatTerpaduPdf(
  draft: UnifiedPerangkatDraft,
  config: SchoolConfig,
  mode: PerangkatTerpaduExportMode = 'all',
): Promise<void> {
  const initialOrientation =
    mode === 'promes_ganjil' || mode === 'promes_genap' ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation: initialOrientation,
    unit: 'mm',
    format: 'a4',
  });
  const palette = COVER_ACCENT_PALETTES[draft.cover.accentColor] ?? COVER_ACCENT_PALETTES.teal;
  let hasPrinted = false;

  const ensurePage = (orientation: 'portrait' | 'landscape') => {
    if (!hasPrinted) {
      hasPrinted = true;
      return;
    }
    doc.addPage('a4', orientation);
  };

  const drawHeader = (title: string, subtitle: string, orientation: 'portrait' | 'landscape') => {
    ensurePage(orientation);
    const pw = doc.internal.pageSize.getWidth();
    const mx = 12;
    let y = drawKopSuratPdf(doc, config, {
      marginX: mx,
      topY: 8,
      extraLine: `${draft.subjectNama} · Kelas ${draft.tingkat} (${draft.fase}) · Tahun Ajaran ${draft.tahunAjaran}`,
    });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(title, pw / 2, y, { align: 'center' });
    y += 4.3;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(subtitle, pw / 2, y, { align: 'center' });
    return { y: y + 4, pw, ph: doc.internal.pageSize.getHeight(), mx };
  };

  const drawSignatures = (afterY: number, orientation: 'portrait' | 'landscape') => {
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const mx = 12;
    let sigY = afterY + 8;
    if (sigY + 32 > ph - 10) {
      doc.addPage('a4', orientation);
      sigY = 20;
    }
    const leftX = mx + 8;
    const rightX = pw - mx - 72;
    const placeDate = `${config.kota ? `${config.kota}, ` : ''}${formatPrintDateDMY()}`;
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text('Mengetahui,', leftX, sigY);
    doc.text('Kepala Sekolah', leftX, sigY + 4.3);
    doc.text(placeDate, rightX, sigY);
    doc.text('Guru Mata Pelajaran', rightX, sigY + 4.3);

    const nameY = sigY + 20;
    doc.setFont('helvetica', 'bold');
    doc.text(draft.cover.kepalaSekolah || config.kepalaSekolah || '-', leftX, nameY);
    doc.text(draft.guruNama || '-', rightX, nameY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(formatNipLabel(draft.cover.nipKepalaSekolah || config.nipKepalaSekolah), leftX, nameY + 4);
    doc.text(formatNipLabel(draft.guruNip), rightX, nameY + 4);
  };

  // --- SECTION 1: COVER PERANGKAT GURU (Portrait) ---
  if (mode === 'all' || mode === 'cover') {
    ensurePage('portrait');
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const [r, g, b] = palette.rgb;
    const [sr, sg, sb] = palette.softRgb;

    if (draft.cover.theme === 'modern_split') {
      doc.setFillColor(r, g, b);
      doc.rect(0, 0, 14, ph, 'F');
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(0.5);
      doc.rect(18, 10, pw - 28, ph - 20);
    } else if (draft.cover.theme === 'editorial_kanvas') {
      doc.setFillColor(r, g, b);
      doc.rect(0, 0, pw, 48, 'F');
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(0.6);
      doc.rect(10, 10, pw - 20, ph - 20);
    } else if (draft.cover.theme === 'nusantara_formal') {
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(1.1);
      doc.rect(9, 9, pw - 18, ph - 18);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([2, 1.5], 0);
      doc.rect(13, 13, pw - 26, ph - 26);
      doc.setLineDashPattern([], 0);
    } else {
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(1.1);
      doc.rect(9, 9, pw - 18, ph - 18);
      doc.setLineWidth(0.35);
      doc.rect(12.5, 12.5, pw - 25, ph - 25);
    }

    const isEditorial = draft.cover.theme === 'editorial_kanvas';
    const centerX = draft.cover.theme === 'modern_split' ? pw / 2 + 4 : pw / 2;

    if (draft.cover.showKopLogos) {
      const leftX = draft.cover.theme === 'modern_split' ? 23 : 18;
      const rightX = pw - 36;
      if (isValidLogoDataUrl(config.logoDinasDataUrl)) {
        try {
          doc.addImage(config.logoDinasDataUrl, getPdfImgType(config.logoDinasDataUrl), leftX, 17, 18, 18);
        } catch {
          // ignore logo error
        }
      }
      if (isValidLogoDataUrl(config.logoSekolahDataUrl)) {
        try {
          doc.addImage(config.logoSekolahDataUrl, getPdfImgType(config.logoSekolahDataUrl), rightX, 17, 18, 18);
        } catch {
          // ignore logo error
        }
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(isEditorial ? 255 : 71, isEditorial ? 255 : 85, isEditorial ? 255 : 105);
    if (draft.cover.namaInstansi) {
      doc.text(draft.cover.namaInstansi.toUpperCase(), centerX, 24, {
        align: 'center',
        maxWidth: pw - 86,
      });
    }
    doc.setFontSize(12);
    doc.setTextColor(isEditorial ? 255 : 15, isEditorial ? 255 : 23, isEditorial ? 255 : 42);
    doc.text((draft.cover.namaSekolah || config.namaSekolah).toUpperCase(), centerX, 32, {
      align: 'center',
      maxWidth: pw - 86,
    });

    const boxX = draft.cover.theme === 'modern_split' ? 28 : 22;
    const boxW = draft.cover.theme === 'modern_split' ? pw - 44 : pw - 44;
    doc.setFillColor(sr, sg, sb);
    doc.setDrawColor(r, g, b);
    doc.setLineWidth(0.45);
    doc.roundedRect(boxX, 58, boxW, 30, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(r, g, b);
    doc.text(draft.cover.judulUtama.toUpperCase(), centerX, 69, {
      align: 'center',
      maxWidth: boxW - 10,
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(draft.cover.subJudul, centerX, 80, {
      align: 'center',
      maxWidth: boxW - 14,
    });

    const imgSrc = resolveCoverImageSrc(draft.cover);
    const imgDataUrl = imgSrc ? await resolveImageAsDataUrl(imgSrc) : '';
    let nextY = 104;
    if (imgDataUrl) {
      const imgW = 96;
      const imgH = 72;
      const imgX = centerX - imgW / 2;
      try {
        doc.setDrawColor(r, g, b);
        doc.setLineWidth(0.4);
        doc.rect(imgX - 1.5, nextY - 1.5, imgW + 3, imgH + 3);
        doc.addImage(imgDataUrl, getPdfImgType(imgDataUrl), imgX, nextY, imgW, imgH);
        nextY += imgH + 14;
      } catch {
        nextY += 10;
      }
    } else {
      nextY += 20;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('MATA PELAJARAN', centerX, nextY, { align: 'center' });
    doc.setFontSize(18);
    doc.setTextColor(15, 23, 42);
    doc.text(draft.subjectNama.toUpperCase(), centerX, nextY + 9, {
      align: 'center',
      maxWidth: pw - 48,
    });
    doc.setFontSize(11);
    doc.setTextColor(r, g, b);
    doc.text(
      `Kelas ${draft.tingkat}  ·  ${draft.fase}  ·  ${draft.cover.semesterLabel}`,
      centerX,
      nextY + 17,
      { align: 'center' },
    );

    autoTable(doc, {
      startY: Math.min(nextY + 26, ph - 82),
      margin: {
        left: draft.cover.theme === 'modern_split' ? 32 : 28,
        right: 28,
      },
      theme: 'grid',
      styles: { fontSize: 9.2, cellPadding: 3, lineColor: [203, 213, 225] },
      columnStyles: {
        0: { cellWidth: 56, fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [51, 65, 85] },
        1: { textColor: [15, 23, 42] },
      },
      body: [
        ['Disusun Oleh (Guru Mapel)', draft.guruNama || '-'],
        ['NIP / NUPTK', draft.guruNip || '-'],
        ['Tahun Ajaran', draft.tahunAjaran],
      ],
    });

    doc.setDrawColor(203, 213, 225);
    doc.line(22, ph - 26, pw - 22, ph - 26);
    if (draft.cover.catatanCover) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(draft.cover.catatanCover, centerX, ph - 20, {
        align: 'center',
        maxWidth: pw - 48,
      });
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(r, g, b);
    doc.text(
      `${draft.cover.namaSekolah || config.namaSekolah}${draft.cover.kota ? ` · ${draft.cover.kota}` : ''} · ${draft.tahunAjaran}`,
      centerX,
      ph - 14,
      { align: 'center' },
    );
  }

  // --- SECTION 2: CP & DISTRIBUSI ATP (+JP) (Portrait) ---
  if (mode === 'all' || mode === 'cp_atp') {
    const hdr = drawHeader(
      'CAPAIAN PEMBELAJARAN (CP) & DISTRIBUSI ALUR TUJUAN PEMBELAJARAN (ATP)',
      `${draft.referensiRegulasi} · Guru: ${draft.guruNama || '-'}`,
      'portrait',
    );
    autoTable(doc, {
      startY: hdr.y,
      margin: { left: hdr.mx, right: hdr.mx },
      head: [['No', 'Elemen CP', 'Deskripsi Capaian Pembelajaran (Fase D)']],
      body: draft.cpElemen.map((el, i) => [String(i + 1), el.nama, el.deskripsi]),
      headStyles: { fillColor: palette.rgb, textColor: 255, fontSize: 8.2 },
      bodyStyles: { fontSize: 7.7, cellPadding: 2.3, valign: 'top' },
      columnStyles: { 0: { cellWidth: 9, halign: 'center' }, 1: { cellWidth: 42, fontStyle: 'bold' } },
    });

    let nextY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? hdr.y) + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Distribusi Alur Tujuan Pembelajaran (ATP) & Alokasi Jam Pelajaran (JP)', hdr.mx, nextY);
    nextY += 2.5;

    const totalJpAll = draft.items.reduce((acc, it) => acc + it.alokasiJp, 0);
    autoTable(doc, {
      startY: nextY,
      margin: { left: hdr.mx, right: hdr.mx },
      head: [['No', 'Sem', 'Kode TP', 'Elemen & Materi', 'Tujuan Pembelajaran', 'JP', 'Profil Lulusan']],
      body: [
        ...draft.items.map((it, idx) => [
          String(idx + 1),
          it.semester === 'Ganjil' ? 'Gjl' : 'Gnp',
          it.kodeTp,
          `${it.elemenCp}\n${it.materiPokok}`,
          it.tujuanPembelajaran,
          String(it.alokasiJp),
          it.profilLulusan,
        ]),
        [
          '',
          '',
          '',
          '',
          'TOTAL ALOKASI JP TAHUNAN',
          `${totalJpAll} JP`,
          '',
        ],
      ],
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.6 },
      bodyStyles: { fontSize: 7.2, cellPadding: 2, valign: 'top' },
      columnStyles: {
        0: { cellWidth: 7, halign: 'center' },
        1: { cellWidth: 9, halign: 'center' },
        2: { cellWidth: 18, fontStyle: 'bold' },
        3: { cellWidth: 34 },
        5: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 28 },
      },
    });
    drawSignatures(
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? nextY + 20,
      'portrait',
    );
  }

  // --- SECTION 3: PERHITUNGAN PEKAN EFEKTIF (Portrait) ---
  if (mode === 'all' || mode === 'pekan') {
    const hdr = drawHeader(
      'ANALISIS & PERHITUNGAN PEKAN EFEKTIF',
      `Guru: ${draft.guruNama || '-'} · Kelas ${draft.tingkat} · TA ${draft.tahunAjaran}`,
      'portrait',
    );
    const renderSemStats = (semCfg: SemesterWeekConfig, startY: number): number => {
      const stats = computeSemesterWeekStats(semCfg);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `Semester ${semCfg.semester} — ${semCfg.jpPerMinggu} JP/Minggu · Cadangan: ${semCfg.cadanganJp} JP`,
        hdr.mx,
        startY,
      );
      autoTable(doc, {
        startY: startY + 2,
        margin: { left: hdr.mx, right: hdr.mx },
        head: [['No', 'Bulan', 'Jml Pekan', 'Tidak Efektif', 'Pekan Efektif', 'Keterangan Pekan Tidak Efektif']],
        body: [
          ...semCfg.months.map((m, idx) => {
            const st = stats.months[idx];
            const reasons = Object.entries(m.nonEffectiveReasons ?? {})
              .filter(([w]) => m.nonEffectiveWeeks.includes(Number(w)))
              .map(([w, r]) => `P${w}: ${r}`)
              .join('; ');
            return [
              String(idx + 1),
              m.monthName,
              String(st.totalWeeks),
              String(st.nonEffectiveCount),
              String(st.effectiveWeeks),
              reasons || '-',
            ];
          }),
          [
            '',
            'JUMLAH',
            String(stats.totalCalendarWeeks),
            String(stats.totalNonEffectiveWeeks),
            String(stats.totalEffectiveWeeks),
            `Total: ${stats.totalEffectiveJp} JP · JP Inti Tatap Muka: ${stats.usableJp} JP`,
          ],
        ],
        headStyles: {
          fillColor: semCfg.semester === 'Ganjil' ? [15, 118, 110] : [3, 105, 161],
          textColor: 255,
          fontSize: 7.8,
        },
        bodyStyles: { fontSize: 7.6, cellPadding: 2.1 },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 26, fontStyle: 'bold' },
          2: { cellWidth: 18, halign: 'center' },
          3: { cellWidth: 22, halign: 'center' },
          4: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
        },
      });
      return ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY) + 7;
    };

    let y = renderSemStats(draft.ganjilConfig, hdr.y + 1);
    y = renderSemStats(draft.genapConfig, y);
    drawSignatures(y, 'portrait');
  }

  // --- SECTION 4: PROGRAM TAHUNAN (PROTA) (Portrait) ---
  if (mode === 'all' || mode === 'prota') {
    const hdr = drawHeader(
      'PROGRAM TAHUNAN (PROTA) — TERSINKRON DENGAN ATP & PEKAN EFEKTIF',
      `Guru: ${draft.guruNama || '-'} · Kelas ${draft.tingkat} · TA ${draft.tahunAjaran}`,
      'portrait',
    );
    const gStats = computeSemesterWeekStats(draft.ganjilConfig);
    const nStats = computeSemesterWeekStats(draft.genapConfig);
    const gItems = draft.items.filter((i) => i.semester === 'Ganjil');
    const nItems = draft.items.filter((i) => i.semester === 'Genap');
    const gTotal = gItems.reduce((a, b) => a + b.alokasiJp, 0);
    const nTotal = nItems.reduce((a, b) => a + b.alokasiJp, 0);

    autoTable(doc, {
      startY: hdr.y,
      margin: { left: hdr.mx, right: hdr.mx },
      head: [['No', 'Sem', 'Kode TP', 'Elemen CP', 'Tujuan Pembelajaran / Materi Pokok', 'JP', 'Profil Lulusan']],
      body: [
        ...draft.items.map((it, idx) => [
          String(idx + 1),
          it.semester,
          it.kodeTp,
          it.elemenCp,
          `${it.tujuanPembelajaran}\nMateri: ${it.materiPokok}`,
          String(it.alokasiJp),
          it.profilLulusan,
        ]),
        [
          '',
          'Ganjil',
          '-',
          'Rekap Semester Ganjil',
          `Target JP Inti Pekan Efektif: ${gStats.usableJp} JP`,
          `${gTotal} JP`,
          '',
        ],
        [
          '',
          'Genap',
          '-',
          'Rekap Semester Genap',
          `Target JP Inti Pekan Efektif: ${nStats.usableJp} JP`,
          `${nTotal} JP`,
          '',
        ],
        [
          '',
          'Total',
          '-',
          'TOTAL TAHUNAN',
          `Target Gabungan Pekan Efektif: ${gStats.usableJp + nStats.usableJp} JP`,
          `${gTotal + nTotal} JP`,
          '',
        ],
      ],
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.7 },
      bodyStyles: { fontSize: 7.2, cellPadding: 2, valign: 'top' },
      columnStyles: {
        0: { cellWidth: 7, halign: 'center' },
        1: { cellWidth: 14, halign: 'center' },
        2: { cellWidth: 18, fontStyle: 'bold' },
        3: { cellWidth: 26 },
        5: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 28 },
      },
    });
    drawSignatures(
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? hdr.y + 30,
      'portrait',
    );
  }

  // --- SECTION 5 & 6: PROGRAM SEMESTER (PROMES) (Landscape) ---
  const renderPromesPdf = (sem: 'Ganjil' | 'Genap', semCfg: SemesterWeekConfig) => {
    const hdr = drawHeader(
      `PROGRAM SEMESTER (PROMES) — SEMESTER ${sem.toUpperCase()}`,
      `Guru: ${draft.guruNama || '-'} · Kelas ${draft.tingkat} · ${semCfg.jpPerMinggu} JP/Minggu · Sel Arsir = Pekan Tidak Efektif`,
      'landscape',
    );
    const cols = getSemesterWeekColumns(semCfg);
    const semItems = draft.items.filter((i) => i.semester === sem);

    const headRow1: Array<{ content: string; rowSpan?: number; colSpan?: number; styles?: Record<string, unknown> }> = [
      { content: 'No', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Kode TP', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Tujuan Pembelajaran / Materi', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
      { content: 'JP', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
    ];
    for (const m of semCfg.months) {
      headRow1.push({
        content: m.monthName.slice(0, 3).toUpperCase(),
        colSpan: m.totalWeeks,
        styles: { halign: 'center' },
      });
    }
    const headRow2 = cols.map((c) => ({
      content: String(c.weekNum),
      styles: {
        halign: 'center' as const,
        fillColor: c.isEffective ? (sem === 'Ganjil' ? [20, 184, 166] : [14, 165, 233]) : [226, 232, 240],
        textColor: c.isEffective ? [255, 255, 255] : [100, 116, 139],
      },
    }));

    const bodyRows = semItems.map((it, idx) => {
      const cells: Array<{ content: string; styles?: Record<string, unknown> }> = [
        { content: String(idx + 1), styles: { halign: 'center' } },
        { content: it.kodeTp, styles: { fontStyle: 'bold' } },
        { content: `${it.materiPokok}\n${it.tujuanPembelajaran}` },
        { content: String(it.alokasiJp), styles: { halign: 'center', fontStyle: 'bold' } },
      ];
      for (const c of cols) {
        const val = c.isEffective ? Number(it.weekAllocations?.[c.key] ?? 0) : 0;
        cells.push({
          content: c.isEffective ? (val > 0 ? String(val) : '') : '×',
          styles: {
            halign: 'center',
            fillColor: !c.isEffective ? [241, 245, 249] : val > 0 ? [204, 251, 241] : [255, 255, 255],
            textColor: !c.isEffective ? [148, 163, 184] : [15, 118, 110],
            fontStyle: val > 0 ? 'bold' : 'normal',
          },
        });
      }
      return cells;
    });

    autoTable(doc, {
      startY: hdr.y,
      margin: { left: 8, right: 8 },
      head: [headRow1 as never, headRow2 as never],
      body: bodyRows as never,
      headStyles: {
        fillColor: sem === 'Ganjil' ? [15, 118, 110] : [3, 105, 161],
        textColor: 255,
        fontSize: 6.5,
        cellPadding: 1.2,
      },
      bodyStyles: { fontSize: 6.2, cellPadding: 1.15, valign: 'middle' },
      columnStyles: {
        0: { cellWidth: 6.5 },
        1: { cellWidth: 16 },
        2: { cellWidth: 62 },
        3: { cellWidth: 8 },
      },
    });
    drawSignatures(
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? hdr.y + 30,
      'landscape',
    );
  };

  if (mode === 'all' || mode === 'promes_ganjil') {
    renderPromesPdf('Ganjil', draft.ganjilConfig);
  }
  if (mode === 'all' || mode === 'promes_genap') {
    renderPromesPdf('Genap', draft.genapConfig);
  }

  // --- SECTION 7: PENENTUAN KKTP (Portrait) ---
  if (mode === 'all' || mode === 'kktp') {
    const hdr = drawHeader(
      'KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)',
      `Ambang Tuntas: ≥ ${draft.kktpThreshold} · Pendekatan: ${methodLabel(draft.kktpMethod)} · Guru: ${draft.guruNama || '-'}`,
      'portrait',
    );

    autoTable(doc, {
      startY: hdr.y,
      margin: { left: hdr.mx, right: hdr.mx },
      head: [['Rentang Nilai', 'Predikat', 'Status', 'Tindak Lanjut (Remedial / Pengayaan)']],
      body: draft.kktpIntervals.map((band) => [
        band.rentang,
        band.predikat,
        band.tuntas ? 'Tuntas' : 'Belum Tuntas',
        band.tindakLanjut,
      ]),
      headStyles: { fillColor: palette.rgb, textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.6, cellPadding: 2.1 },
      columnStyles: { 0: { cellWidth: 24, halign: 'center', fontStyle: 'bold' }, 2: { cellWidth: 24, halign: 'center' } },
    });

    const nextY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? hdr.y) + 6;
    autoTable(doc, {
      startY: nextY,
      margin: { left: hdr.mx, right: hdr.mx },
      head: [['Kode TP', 'Materi & Indikator KKTP', 'Perlu Bimbingan', 'Cukup', 'Baik (Tuntas)', 'Sangat Baik']],
      body: draft.items.map((it) => [
        `${it.kodeTp}\n(${it.semester === 'Ganjil' ? 'Gjl' : 'Gnp'})`,
        `${it.materiPokok}\n${it.kktpIndikator}`,
        it.rubrikPerluBimbingan,
        it.rubrikCukup,
        it.rubrikBaik,
        it.rubrikSangatBaik,
      ]),
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.2 },
      bodyStyles: { fontSize: 6.8, cellPadding: 1.8, valign: 'top' },
      columnStyles: { 0: { cellWidth: 16, fontStyle: 'bold' }, 1: { cellWidth: 40 } },
    });
    drawSignatures(
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? nextY + 20,
      'portrait',
    );
  }

  doc.save(`Perangkat_Terpadu_${safeSlug(draft.subjectNama)}_Kls${draft.tingkat}_${mode}.pdf`);
}

// =============================================================================
// 2. UNIFIED WORD (.DOCX) EXPORT
// =============================================================================

export async function exportPerangkatTerpaduDocx(
  draft: UnifiedPerangkatDraft,
  config: SchoolConfig,
): Promise<void> {
  const palette = COVER_ACCENT_PALETTES[draft.cover.accentColor] ?? COVER_ACCENT_PALETTES.teal;
  const imgSrc = resolveCoverImageSrc(draft.cover);
  const imgDataUrl = imgSrc ? await resolveImageAsDataUrl(imgSrc) : '';
  const imgPayload = imgDataUrl ? dataUrlToBytes(imgDataUrl) : null;

  const kopBlocks = await buildDocxKopSuratBlocks(config, {
    extraLine: `${draft.subjectNama} · Kelas ${draft.tingkat} (${draft.fase}) · Tahun Ajaran ${draft.tahunAjaran}`,
  });

  // COVER SECTION
  const coverChildren: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 40 },
      children: [
        new TextRun({
          text: (draft.cover.namaInstansi || '').toUpperCase(),
          bold: true,
          size: 22,
          color: '475569',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 280 },
      children: [
        new TextRun({
          text: (draft.cover.namaSekolah || config.namaSekolah).toUpperCase(),
          bold: true,
          size: 28,
          color: '0F172A',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeDocxCell(draft.cover.judulUtama.toUpperCase(), {
              bold: true,
              fill: palette.softHex.replace('#', ''),
              color: palette.primaryHex.replace('#', ''),
              size: 30,
              align: AlignmentType.CENTER,
            }),
          ],
        }),
        new TableRow({
          children: [
            makeDocxCell(draft.cover.subJudul, {
              fill: palette.softHex.replace('#', ''),
              color: '334155',
              size: 20,
              align: AlignmentType.CENTER,
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ text: '', spacing: { after: 220 } }),
  ];

  if (imgPayload) {
    coverChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 220 },
        children: [
          new ImageRun({
            data: imgPayload.bytes,
            type: imgPayload.type,
            transformation: { width: 320, height: 240 },
          }),
        ],
      }),
    );
  }

  coverChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [new TextRun({ text: 'MATA PELAJARAN', bold: true, color: '64748B', size: 18 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({ text: draft.subjectNama.toUpperCase(), bold: true, color: '0F172A', size: 34 }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 260 },
      children: [
        new TextRun({
          text: `Kelas ${draft.tingkat} · ${draft.fase} · ${draft.cover.semesterLabel}`,
          bold: true,
          color: palette.primaryHex.replace('#', ''),
          size: 22,
        }),
      ],
    }),
    new Table({
      width: { size: 90, type: WidthType.PERCENTAGE },
      alignment: AlignmentType.CENTER,
      rows: [
        new TableRow({
          children: [
            makeDocxCell('Disusun Oleh (Guru Mapel)', { bold: true, fill: 'F8FAFC', widthPct: 40, size: 19 }),
            makeDocxCell(draft.guruNama || '-', { bold: true, widthPct: 60, size: 19 }),
          ],
        }),
        new TableRow({
          children: [
            makeDocxCell('NIP / NUPTK', { bold: true, fill: 'F8FAFC', widthPct: 40, size: 19 }),
            makeDocxCell(draft.guruNip || '-', { widthPct: 60, size: 19 }),
          ],
        }),
        new TableRow({
          children: [
            makeDocxCell('Tahun Ajaran', { bold: true, fill: 'F8FAFC', widthPct: 40, size: 19 }),
            makeDocxCell(draft.tahunAjaran, { bold: true, widthPct: 60, size: 19 }),
          ],
        }),
      ],
    }),
  );

  // PORTRAIT CONTENT (CP, ATP, Pekan Efektif, Prota, KKTP)
  const gStats = computeSemesterWeekStats(draft.ganjilConfig);
  const nStats = computeSemesterWeekStats(draft.genapConfig);
  const buildPekanTable = (cfg: SemesterWeekConfig) => {
    const stats = computeSemesterWeekStats(cfg);
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeDocxCell('Bulan', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 18 }),
            makeDocxCell('Jml Pekan', { bold: true, fill: '0F766E', color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 12 }),
            makeDocxCell('Tidak Efektif', { bold: true, fill: '0F766E', color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 13 }),
            makeDocxCell('Efektif', { bold: true, fill: '0F766E', color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 12 }),
            makeDocxCell('Keterangan Pekan Tidak Efektif', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 45 }),
          ],
        }),
        ...cfg.months.map((m, i) => {
          const st = stats.months[i];
          const reasons = Object.entries(m.nonEffectiveReasons ?? {})
            .filter(([w]) => m.nonEffectiveWeeks.includes(Number(w)))
            .map(([w, r]) => `P${w}: ${r}`)
            .join('; ');
          return new TableRow({
            children: [
              makeDocxCell(m.monthName, { bold: true }),
              makeDocxCell(String(st.totalWeeks), { align: AlignmentType.CENTER }),
              makeDocxCell(String(st.nonEffectiveCount), { align: AlignmentType.CENTER }),
              makeDocxCell(String(st.effectiveWeeks), { bold: true, align: AlignmentType.CENTER }),
              makeDocxCell(reasons || '-'),
            ],
          });
        }),
        new TableRow({
          children: [
            makeDocxCell('TOTAL', { bold: true, fill: 'F0FDFA' }),
            makeDocxCell(String(stats.totalCalendarWeeks), { bold: true, fill: 'F0FDFA', align: AlignmentType.CENTER }),
            makeDocxCell(String(stats.totalNonEffectiveWeeks), { bold: true, fill: 'F0FDFA', align: AlignmentType.CENTER }),
            makeDocxCell(String(stats.totalEffectiveWeeks), { bold: true, fill: 'F0FDFA', align: AlignmentType.CENTER }),
            makeDocxCell(`Total: ${stats.totalEffectiveJp} JP · JP Inti: ${stats.usableJp} JP`, { bold: true, fill: 'F0FDFA' }),
          ],
        }),
      ],
    });
  };

  const portraitChildren: Array<Paragraph | Table> = [
    ...kopBlocks,
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 80 },
      children: [new TextRun({ text: 'A. CAPAIAN PEMBELAJARAN (CP) & DISTRIBUSI ATP (+JP)', bold: true, size: 22 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeDocxCell('Elemen CP', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 26 }),
            makeDocxCell('Deskripsi Capaian Pembelajaran', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 74 }),
          ],
        }),
        ...draft.cpElemen.map(
          (el) =>
            new TableRow({
              children: [makeDocxCell(el.nama, { bold: true }), makeDocxCell(el.deskripsi)],
            }),
        ),
      ],
    }),
    new Paragraph({ text: '', spacing: { after: 120 } }),
    new Paragraph({
      spacing: { before: 80, after: 60 },
      children: [new TextRun({ text: 'B. PROGRAM TAHUNAN (PROTA) & DISTRIBUSI JP', bold: true, size: 22 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeDocxCell('Sem', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 9, align: AlignmentType.CENTER }),
            makeDocxCell('Kode TP', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 12 }),
            makeDocxCell('Elemen & Materi', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 22 }),
            makeDocxCell('Tujuan Pembelajaran', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 34 }),
            makeDocxCell('JP', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 8, align: AlignmentType.CENTER }),
            makeDocxCell('Profil Lulusan', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 15 }),
          ],
        }),
        ...draft.items.map(
          (it) =>
            new TableRow({
              children: [
                makeDocxCell(it.semester === 'Ganjil' ? 'Gjl' : 'Gnp', { align: AlignmentType.CENTER }),
                makeDocxCell(it.kodeTp, { bold: true }),
                makeDocxCell(`${it.elemenCp} — ${it.materiPokok}`),
                makeDocxCell(it.tujuanPembelajaran),
                makeDocxCell(String(it.alokasiJp), { bold: true, align: AlignmentType.CENTER }),
                makeDocxCell(it.profilLulusan),
              ],
            }),
        ),
        new TableRow({
          children: [
            makeDocxCell(`TOTAL JP TAHUNAN (Target Pekan Efektif: ${gStats.usableJp + nStats.usableJp} JP)`, {
              bold: true,
              fill: 'F0FDFA',
              colSpan: 4,
              align: AlignmentType.RIGHT,
            }),
            makeDocxCell(`${draft.items.reduce((a, b) => a + b.alokasiJp, 0)} JP`, {
              bold: true,
              fill: 'F0FDFA',
              align: AlignmentType.CENTER,
            }),
            makeDocxCell('', { fill: 'F0FDFA' }),
          ],
        }),
      ],
    }),
    new Paragraph({ text: '', spacing: { after: 140 } }),
    new Paragraph({
      spacing: { before: 80, after: 60 },
      children: [new TextRun({ text: 'C. PERHITUNGAN PEKAN EFEKTIF — SEMESTER GANJIL', bold: true, size: 22 })],
    }),
    buildPekanTable(draft.ganjilConfig),
    new Paragraph({ text: '', spacing: { after: 100 } }),
    new Paragraph({
      spacing: { before: 60, after: 60 },
      children: [new TextRun({ text: 'D. PERHITUNGAN PEKAN EFEKTIF — SEMESTER GENAP', bold: true, size: 22 })],
    }),
    buildPekanTable(draft.genapConfig),
    new Paragraph({ text: '', spacing: { after: 140 } }),
    new Paragraph({
      spacing: { before: 80, after: 60 },
      children: [
        new TextRun({
          text: `E. PENENTUAN KKTP (Ambang Tuntas: ≥ ${draft.kktpThreshold} · ${methodLabel(draft.kktpMethod)})`,
          bold: true,
          size: 22,
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeDocxCell('Rentang', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 16, align: AlignmentType.CENTER }),
            makeDocxCell('Predikat', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 24 }),
            makeDocxCell('Status', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 16, align: AlignmentType.CENTER }),
            makeDocxCell('Tindak Lanjut', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 44 }),
          ],
        }),
        ...draft.kktpIntervals.map(
          (b) =>
            new TableRow({
              children: [
                makeDocxCell(b.rentang, { bold: true, align: AlignmentType.CENTER }),
                makeDocxCell(b.predikat),
                makeDocxCell(b.tuntas ? 'Tuntas' : 'Belum Tuntas', { align: AlignmentType.CENTER }),
                makeDocxCell(b.tindakLanjut),
              ],
            }),
        ),
      ],
    }),
    new Paragraph({ text: '', spacing: { after: 100 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeDocxCell('Kode TP', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 10 }),
            makeDocxCell('Indikator KKTP', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 24 }),
            makeDocxCell('Perlu Bimbingan', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 16.5 }),
            makeDocxCell('Cukup', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 16.5 }),
            makeDocxCell('Baik (Tuntas)', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 16.5 }),
            makeDocxCell('Sangat Baik', { bold: true, fill: '0F766E', color: 'FFFFFF', widthPct: 16.5 }),
          ],
        }),
        ...draft.items.map(
          (it) =>
            new TableRow({
              children: [
                makeDocxCell(`${it.kodeTp} (${it.semester === 'Ganjil' ? 'Gjl' : 'Gnp'})`, { bold: true, size: 15 }),
                makeDocxCell(it.kktpIndikator, { size: 15 }),
                makeDocxCell(it.rubrikPerluBimbingan, { size: 15 }),
                makeDocxCell(it.rubrikCukup, { size: 15 }),
                makeDocxCell(it.rubrikBaik, { size: 15 }),
                makeDocxCell(it.rubrikSangatBaik, { size: 15 }),
              ],
            }),
        ),
      ],
    }),
    new Paragraph({ text: '', spacing: { after: 180 } }),
    buildDocxSignatureTable(draft, config),
  ];

  // LANDSCAPE SECTION FOR PROMES
  const buildPromesDocxTable = (sem: 'Ganjil' | 'Genap', cfg: SemesterWeekConfig) => {
    const cols = getSemesterWeekColumns(cfg);
    const semItems = draft.items.filter((i) => i.semester === sem);
    const fillHex = sem === 'Ganjil' ? '0F766E' : '0369A1';
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeDocxCell('Kode TP', { bold: true, fill: fillHex, color: 'FFFFFF', size: 14 }),
            makeDocxCell('Materi / TP', { bold: true, fill: fillHex, color: 'FFFFFF', size: 14 }),
            makeDocxCell('JP', { bold: true, fill: fillHex, color: 'FFFFFF', size: 14, align: AlignmentType.CENTER }),
            ...cols.map((c) =>
              makeDocxCell(`${c.monthName.slice(0, 3)}${c.weekNum}`, {
                bold: true,
                fill: c.isEffective ? fillHex : 'E2E8F0',
                color: c.isEffective ? 'FFFFFF' : '64748B',
                size: 12,
                align: AlignmentType.CENTER,
              }),
            ),
          ],
        }),
        ...semItems.map(
          (it) =>
            new TableRow({
              children: [
                makeDocxCell(it.kodeTp, { bold: true, size: 13 }),
                makeDocxCell(it.materiPokok, { size: 13 }),
                makeDocxCell(String(it.alokasiJp), { bold: true, size: 13, align: AlignmentType.CENTER }),
                ...cols.map((c) => {
                  const val = c.isEffective ? Number(it.weekAllocations?.[c.key] ?? 0) : 0;
                  return makeDocxCell(c.isEffective ? (val > 0 ? String(val) : '') : '×', {
                    size: 12,
                    align: AlignmentType.CENTER,
                    fill: !c.isEffective ? 'F1F5F9' : val > 0 ? 'CCFBF1' : undefined,
                    color: !c.isEffective ? '94A3B8' : '0F766E',
                    bold: val > 0,
                  });
                }),
              ],
            }),
        ),
      ],
    });
  };

  const doc = new Document({
    sections: [
      {
        properties: { page: { margin: { top: 680, bottom: 680, left: 720, right: 720 } } },
        children: coverChildren,
      },
      {
        properties: { page: { margin: { top: 640, bottom: 640, left: 640, right: 640 } } },
        children: portraitChildren,
      },
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 520, bottom: 520, left: 480, right: 480 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: `F. PROGRAM SEMESTER (PROMES) GANJIL — ${draft.subjectNama.toUpperCase()} KELAS ${draft.tingkat}`,
                bold: true,
                size: 20,
              }),
            ],
          }),
          buildPromesDocxTable('Ganjil', draft.ganjilConfig),
          new Paragraph({ text: '', spacing: { after: 160 } }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: `G. PROGRAM SEMESTER (PROMES) GENAP — ${draft.subjectNama.toUpperCase()} KELAS ${draft.tingkat}`,
                bold: true,
                size: 20,
              }),
            ],
          }),
          buildPromesDocxTable('Genap', draft.genapConfig),
          new Paragraph({ text: '', spacing: { after: 160 } }),
          buildDocxSignatureTable(draft, config),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `Perangkat_Terpadu_${safeSlug(draft.subjectNama)}_Kls${draft.tingkat}.docx`);
}

// =============================================================================
// 3. UNIFIED EXCEL (.XLSX) EXPORT (5 Synced Sheets)
// =============================================================================

export function exportPerangkatTerpaduExcel(
  draft: UnifiedPerangkatDraft,
  config: SchoolConfig,
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Capaian Pembelajaran
  const cpRows = [
    [config.namaSekolah || 'SMP'],
    [`CAPAIAN PEMBELAJARAN (CP) — ${draft.subjectNama} · Kelas ${draft.tingkat} (${draft.fase})`],
    [`Regulasi: ${draft.referensiRegulasi}`, '', `Guru: ${draft.guruNama}`, `NIP: ${draft.guruNip || '-'}`],
    [],
    ['No', 'Elemen CP', 'Deskripsi Capaian Pembelajaran'],
    ...draft.cpElemen.map((e, i) => [i + 1, e.nama, e.deskripsi]),
  ];
  const wsCp = XLSX.utils.aoa_to_sheet(cpRows);
  wsCp['!cols'] = [{ wch: 6 }, { wch: 28 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, wsCp, 'Capaian Pembelajaran');

  // Sheet 2: Distribusi ATP & Prota
  const gStats = computeSemesterWeekStats(draft.ganjilConfig);
  const nStats = computeSemesterWeekStats(draft.genapConfig);
  const atpRows = [
    [`DISTRIBUSI ATP & PROGRAM TAHUNAN (PROTA) — ${draft.subjectNama} · Kelas ${draft.tingkat}`],
    [`TA ${draft.tahunAjaran}`, `Guru: ${draft.guruNama}`, `Target JP Inti Gjl: ${gStats.usableJp}`, `Target JP Inti Gnp: ${nStats.usableJp}`],
    [],
    ['No', 'Semester', 'Kode TP', 'Elemen CP', 'Materi Pokok', 'Tujuan Pembelajaran', 'Alokasi JP', 'Terjadwal Promes', 'Profil Lulusan'],
    ...draft.items.map((it, idx) => {
      const sched = getItemScheduledJp(
        {
          ...it,
        },
        it.semester === 'Ganjil' ? draft.ganjilConfig : draft.genapConfig,
      );
      return [
        idx + 1,
        it.semester,
        it.kodeTp,
        it.elemenCp,
        it.materiPokok,
        it.tujuanPembelajaran,
        it.alokasiJp,
        sched,
        it.profilLulusan,
      ];
    }),
  ];
  const wsAtp = XLSX.utils.aoa_to_sheet(atpRows);
  wsAtp['!cols'] = [
    { wch: 5 },
    { wch: 10 },
    { wch: 14 },
    { wch: 24 },
    { wch: 28 },
    { wch: 56 },
    { wch: 12 },
    { wch: 15 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, wsAtp, 'ATP & Prota');

  // Sheet 3: Pekan Efektif
  const buildPekanSheetRows = (cfg: SemesterWeekConfig) => {
    const st = computeSemesterWeekStats(cfg);
    return [
      [`SEMESTER ${cfg.semester.toUpperCase()} — ${cfg.jpPerMinggu} JP/Minggu · Cadangan ${cfg.cadanganJp} JP`],
      ['Bulan', 'Jumlah Pekan', 'Pekan Tidak Efektif', 'Pekan Efektif', 'JP Efektif', 'Keterangan'],
      ...cfg.months.map((m, i) => [
        m.monthName,
        st.months[i].totalWeeks,
        st.months[i].nonEffectiveCount,
        st.months[i].effectiveWeeks,
        st.months[i].effectiveWeeks * cfg.jpPerMinggu,
        Object.entries(m.nonEffectiveReasons ?? {})
          .filter(([w]) => m.nonEffectiveWeeks.includes(Number(w)))
          .map(([w, r]) => `P${w}: ${r}`)
          .join('; '),
      ]),
      ['TOTAL', st.totalCalendarWeeks, st.totalNonEffectiveWeeks, st.totalEffectiveWeeks, st.totalEffectiveJp, `JP Inti: ${st.usableJp}`],
    ];
  };
  const wsPekan = XLSX.utils.aoa_to_sheet([
    ...buildPekanSheetRows(draft.ganjilConfig),
    [],
    ...buildPekanSheetRows(draft.genapConfig),
  ]);
  wsPekan['!cols'] = [{ wch: 18 }, { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 12 }, { wch: 46 }];
  XLSX.utils.book_append_sheet(wb, wsPekan, 'Pekan Efektif');

  // Sheet 4: Promes
  const gCols = getSemesterWeekColumns(draft.ganjilConfig);
  const nCols = getSemesterWeekColumns(draft.genapConfig);
  const promesRows: Array<Array<string | number>> = [
    [`PROGRAM SEMESTER (PROMES) GANJIL — ${draft.subjectNama} Kelas ${draft.tingkat}`],
    ['Kode TP', 'Materi Pokok', 'JP', ...gCols.map((c) => `${c.monthName.slice(0, 3)} P${c.weekNum}${c.isEffective ? '' : ' (X)'}`)],
    ...draft.items
      .filter((i) => i.semester === 'Ganjil')
      .map((it) => [
        it.kodeTp,
        it.materiPokok,
        it.alokasiJp,
        ...gCols.map((c) => (c.isEffective ? Number(it.weekAllocations?.[c.key] ?? 0) || '' : 'X')),
      ]),
    [],
    [`PROGRAM SEMESTER (PROMES) GENAP — ${draft.subjectNama} Kelas ${draft.tingkat}`],
    ['Kode TP', 'Materi Pokok', 'JP', ...nCols.map((c) => `${c.monthName.slice(0, 3)} P${c.weekNum}${c.isEffective ? '' : ' (X)'}`)],
    ...draft.items
      .filter((i) => i.semester === 'Genap')
      .map((it) => [
        it.kodeTp,
        it.materiPokok,
        it.alokasiJp,
        ...nCols.map((c) => (c.isEffective ? Number(it.weekAllocations?.[c.key] ?? 0) || '' : 'X')),
      ]),
  ];
  const wsPromes = XLSX.utils.aoa_to_sheet(promesRows);
  XLSX.utils.book_append_sheet(wb, wsPromes, 'Promes');

  // Sheet 5: Penentuan KKTP
  const kktpRows = [
    [`PENENTUAN KKTP — ${draft.subjectNama} Kelas ${draft.tingkat}`],
    [`Ambang Tuntas: ≥ ${draft.kktpThreshold}`, `Pendekatan: ${methodLabel(draft.kktpMethod)}`],
    [],
    ['Rentang Nilai', 'Predikat', 'Tuntas?', 'Tindak Lanjut'],
    ...draft.kktpIntervals.map((b) => [b.rentang, b.predikat, b.tuntas ? 'Ya (Tuntas)' : 'Belum Tuntas', b.tindakLanjut]),
    [],
    ['Kode TP', 'Semester', 'Materi Pokok', 'Indikator KKTP', 'Perlu Bimbingan', 'Cukup', 'Baik (Tuntas)', 'Sangat Baik'],
    ...draft.items.map((it) => [
      it.kodeTp,
      it.semester,
      it.materiPokok,
      it.kktpIndikator,
      it.rubrikPerluBimbingan,
      it.rubrikCukup,
      it.rubrikBaik,
      it.rubrikSangatBaik,
    ]),
  ];
  const wsKktp = XLSX.utils.aoa_to_sheet(kktpRows);
  wsKktp['!cols'] = [
    { wch: 14 },
    { wch: 10 },
    { wch: 24 },
    { wch: 40 },
    { wch: 30 },
    { wch: 30 },
    { wch: 30 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsKktp, 'Penentuan KKTP');

  XLSX.writeFile(wb, `Perangkat_Terpadu_${safeSlug(draft.subjectNama)}_Kls${draft.tingkat}.xlsx`);
}
