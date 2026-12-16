import {
  AlignmentType,
  BorderStyle,
  ImageRun,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { jsPDF } from 'jspdf';
import type { SchoolConfig } from '../types/curriculum.ts';

const MAX_LOGO_DATA_URL_LENGTH = 165000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Format gambar tidak valid atau rusak.'));
    img.src = src;
  });
}

/**
 * Compress uploaded logo image into transparent PNG (or JPEG fallback if needed)
 * capped safely below Firestore's 180k char rule limit so Word & PDF exports stay crisp.
 */
export async function compressLogoImageFile(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
  if (file.type && !allowed.includes(file.type.toLowerCase())) {
    throw new Error('Gunakan file logo berformat PNG, JPG, WebP, atau SVG.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Ukuran file logo maksimal 8 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  const srcWidth = img.naturalWidth || img.width || 240;
  const srcHeight = img.naturalHeight || img.height || 240;

  if (srcWidth <= 0 || srcHeight <= 0) {
    throw new Error('Dimensi gambar logo tidak valid.');
  }

  const dimensions = [240, 190, 150, 120, 96];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan kanvas gambar.');
  }

  // First try transparent PNG at progressively smaller bounds
  for (const maxDim of dimensions) {
    const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    const w = Math.max(24, Math.round(srcWidth * scale));
    const h = Math.max(24, Math.round(srcHeight * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length <= MAX_LOGO_DATA_URL_LENGTH) {
      return pngUrl;
    }
  }

  // Fallback to JPEG with white background for very detailed photographic logos
  for (const maxDim of [220, 180, 140]) {
    const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    const w = Math.max(24, Math.round(srcWidth * scale));
    const h = Math.max(24, Math.round(srcHeight * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    for (const q of [0.88, 0.78, 0.65]) {
      const jpgUrl = canvas.toDataURL('image/jpeg', q);
      if (jpgUrl.length <= MAX_LOGO_DATA_URL_LENGTH) {
        return jpgUrl;
      }
    }
  }

  throw new Error('Logo terlalu besar setelah dikompresi. Gunakan gambar dengan resolusi lebih sederhana.');
}

export function isValidLogoDataUrl(val?: string): val is string {
  return Boolean(
    val &&
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val.trim()) &&
      val.trim().length <= 180000,
  );
}

export function hasOfficialKopSurat(config: SchoolConfig): boolean {
  return Boolean(
    config.kopInstansi1?.trim() ||
      config.kopInstansi2?.trim() ||
      config.kopAlamat?.trim() ||
      config.kopKontak?.trim() ||
      isValidLogoDataUrl(config.logoDinasDataUrl) ||
      isValidLogoDataUrl(config.logoSekolahDataUrl),
  );
}

export function buildKopContactLine(config: SchoolConfig, extraLine?: string): string {
  const parts: string[] = [];
  if (config.kopKontak?.trim()) {
    parts.push(config.kopKontak.trim());
  }
  const npsn = config.npsn?.trim();
  if (npsn && !config.kopKontak?.toLowerCase().includes('npsn')) {
    parts.push(`NPSN: ${npsn}`);
  }
  if (extraLine?.trim()) {
    parts.push(extraLine.trim());
  }
  if (parts.length === 0 && config.kota?.trim()) {
    parts.push(config.kota.trim());
  }
  return parts.join(' · ');
}

function getPdfImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (/^data:image\/(jpeg|jpg)/i.test(dataUrl)) return 'JPEG';
  if (/^data:image\/webp/i.test(dataUrl)) return 'WEBP';
  return 'PNG';
}

function addLogoBoxToPdf(
  doc: jsPDF,
  dataUrl: string,
  boxX: number,
  boxY: number,
  boxSize: number,
): void {
  try {
    const fmt = getPdfImageFormat(dataUrl);
    const props = doc.getImageProperties(dataUrl);
    const iw = props.width || 1;
    const ih = props.height || 1;
    const scale = Math.min(boxSize / iw, boxSize / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    const dx = boxX + (boxSize - drawW) / 2;
    const dy = boxY + (boxSize - drawH) / 2;
    doc.addImage(dataUrl, fmt, dx, dy, drawW, drawH);
  } catch {
    // Ignore invalid image safely so PDF export never aborts
  }
}

/**
 * Draws the official school letterhead (Kop Surat + optional left/right logos + double divider)
 * onto a jsPDF document and returns the Y coordinate (in mm) right below the divider.
 */
export function drawKopSuratPdf(
  doc: jsPDF,
  config: SchoolConfig,
  options?: {
    marginX?: number;
    topY?: number;
    extraLine?: string;
    compact?: boolean;
  },
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = options?.marginX ?? 14;
  const topY = options?.topY ?? 10;
  const compact = Boolean(options?.compact);

  const hasLeftLogo = isValidLogoDataUrl(config.logoDinasDataUrl);
  const hasRightLogo = isValidLogoDataUrl(config.logoSekolahDataUrl);
  const hasAnyLogo = hasLeftLogo || hasRightLogo;

  const logoBoxSize = compact ? 15 : 19;
  const logoReserve = hasAnyLogo ? logoBoxSize + 5 : 0;
  const textAreaLeft = marginX + logoReserve;
  const textAreaWidth = pageWidth - marginX * 2 - logoReserve * 2;
  const centerX = textAreaLeft + textAreaWidth / 2;

  const inst1 = config.kopInstansi1?.trim().toUpperCase() || '';
  const inst2 = config.kopInstansi2?.trim().toUpperCase() || '';
  const schoolName = (config.namaSekolah || 'SATUAN PENDIDIKAN').trim().toUpperCase();
  const alamat = config.kopAlamat?.trim() || '';
  const contactLine = buildKopContactLine(config, options?.extraLine);

  let cursorY = topY + 3.5;

  if (inst1) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compact ? 9 : 10);
    doc.setTextColor(15, 23, 42);
    const lines = doc.splitTextToSize(inst1, textAreaWidth) as string[];
    for (const line of lines) {
      doc.text(line, centerX, cursorY, { align: 'center' });
      cursorY += compact ? 3.8 : 4.3;
    }
  }

  if (inst2) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compact ? 9.5 : 10.5);
    doc.setTextColor(15, 23, 42);
    const lines = doc.splitTextToSize(inst2, textAreaWidth) as string[];
    for (const line of lines) {
      doc.text(line, centerX, cursorY, { align: 'center' });
      cursorY += compact ? 4 : 4.5;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 11.5 : 13);
  doc.setTextColor(15, 23, 42);
  const schoolLines = doc.splitTextToSize(schoolName, textAreaWidth) as string[];
  for (const line of schoolLines) {
    doc.text(line, centerX, cursorY, { align: 'center' });
    cursorY += compact ? 4.5 : 5;
  }

  if (alamat) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 7.8 : 8.5);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(alamat, textAreaWidth) as string[];
    for (const line of lines) {
      doc.text(line, centerX, cursorY, { align: 'center' });
      cursorY += compact ? 3.4 : 3.7;
    }
  }

  if (contactLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 7.5 : 8);
    doc.setTextColor(71, 85, 105);
    const lines = doc.splitTextToSize(contactLine, textAreaWidth) as string[];
    for (const line of lines) {
      doc.text(line, centerX, cursorY, { align: 'center' });
      cursorY += compact ? 3.3 : 3.6;
    }
  }

  const contentBottomY = Math.max(cursorY - 1.5, hasAnyLogo ? topY + logoBoxSize + 1.5 : cursorY);
  const logoTopY = topY + Math.max(0, (contentBottomY - topY - logoBoxSize) / 2);

  if (hasLeftLogo && config.logoDinasDataUrl) {
    addLogoBoxToPdf(doc, config.logoDinasDataUrl, marginX, logoTopY, logoBoxSize);
  }
  if (hasRightLogo && config.logoSekolahDataUrl) {
    addLogoBoxToPdf(
      doc,
      config.logoSekolahDataUrl,
      pageWidth - marginX - logoBoxSize,
      logoTopY,
      logoBoxSize,
    );
  }

  const ruleY = contentBottomY + 1.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.75);
  doc.line(marginX, ruleY, pageWidth - marginX, ruleY);
  doc.setLineWidth(0.25);
  doc.line(marginX, ruleY + 0.9, pageWidth - marginX, ruleY + 0.9);

  return ruleY + (compact ? 4.5 : 5.5);
}

function dataUrlToDocxImage(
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

async function getLogoTransformation(
  dataUrl: string,
  maxBoxPx = 68,
): Promise<{ width: number; height: number }> {
  try {
    const img = await loadImageElement(dataUrl);
    const w = img.naturalWidth || img.width || maxBoxPx;
    const h = img.naturalHeight || img.height || maxBoxPx;
    const scale = Math.min(maxBoxPx / w, maxBoxPx / h);
    return {
      width: Math.max(24, Math.round(w * scale)),
      height: Math.max(24, Math.round(h * scale)),
    };
  } catch {
    return { width: maxBoxPx, height: maxBoxPx };
  }
}

const DOCX_NO_BORDER = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
} as const;

/**
 * Builds official Kop Surat blocks (3-column borderless logo+text table + double bottom divider)
 * for Word (.docx) documents using the `docx` library.
 */
export async function buildDocxKopSuratBlocks(
  config: SchoolConfig,
  options?: { extraLine?: string },
): Promise<Array<Paragraph | Table>> {
  const leftLogoUrl = isValidLogoDataUrl(config.logoDinasDataUrl) ? config.logoDinasDataUrl : '';
  const rightLogoUrl = isValidLogoDataUrl(config.logoSekolahDataUrl) ? config.logoSekolahDataUrl : '';

  const inst1 = config.kopInstansi1?.trim().toUpperCase() || '';
  const inst2 = config.kopInstansi2?.trim().toUpperCase() || '';
  const schoolName = (config.namaSekolah || 'SATUAN PENDIDIKAN').trim().toUpperCase();
  const alamat = config.kopAlamat?.trim() || '';
  const contactLine = buildKopContactLine(config, options?.extraLine);

  const centerParagraphs: Paragraph[] = [];
  if (inst1) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 15 },
        children: [
          new TextRun({
            text: inst1,
            bold: true,
            size: 21,
            font: 'Calibri',
            color: '0F172A',
          }),
        ],
      }),
    );
  }
  if (inst2) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 20 },
        children: [
          new TextRun({
            text: inst2,
            bold: true,
            size: 22,
            font: 'Calibri',
            color: '0F172A',
          }),
        ],
      }),
    );
  }
  centerParagraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 25 },
      children: [
        new TextRun({
          text: schoolName,
          bold: true,
          size: 27,
          font: 'Calibri',
          color: '0F172A',
        }),
      ],
    }),
  );
  if (alamat) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 20 },
        children: [
          new TextRun({
            text: alamat,
            size: 18,
            font: 'Calibri',
            color: '334155',
          }),
        ],
      }),
    );
  }
  if (contactLine) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 20 },
        children: [
          new TextRun({
            text: contactLine,
            size: 17,
            font: 'Calibri',
            color: '475569',
          }),
        ],
      }),
    );
  }

  const blocks: Array<Paragraph | Table> = [];
  const leftData = leftLogoUrl ? dataUrlToDocxImage(leftLogoUrl) : null;
  const rightData = rightLogoUrl ? dataUrlToDocxImage(rightLogoUrl) : null;

  if (leftData || rightData) {
    const leftSize = leftLogoUrl ? await getLogoTransformation(leftLogoUrl, 64) : { width: 64, height: 64 };
    const rightSize = rightLogoUrl ? await getLogoTransformation(rightLogoUrl, 64) : { width: 64, height: 64 };

    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: DOCX_NO_BORDER,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 15, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: leftData
                      ? [
                          new ImageRun({
                            type: leftData.type,
                            data: leftData.bytes,
                            transformation: leftSize,
                          }),
                        ]
                      : [],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 70, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                children: centerParagraphs,
              }),
              new TableCell({
                width: { size: 15, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: rightData
                      ? [
                          new ImageRun({
                            type: rightData.type,
                            data: rightData.bytes,
                            transformation: rightSize,
                          }),
                        ]
                      : [],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
  } else {
    blocks.push(...centerParagraphs);
  }

  blocks.push(
    new Paragraph({
      spacing: { before: 40, after: 140 },
      border: {
        bottom: {
          color: '0F172A',
          space: 1,
          style: BorderStyle.DOUBLE,
          size: 12,
        },
      },
      children: [],
    }),
  );

  return blocks;
}

function escapeHtmlAttr(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildWordHtmlKopSurat(
  config: SchoolConfig,
  options?: { extraLine?: string },
): string {
  const leftLogo = isValidLogoDataUrl(config.logoDinasDataUrl) ? config.logoDinasDataUrl : '';
  const rightLogo = isValidLogoDataUrl(config.logoSekolahDataUrl) ? config.logoSekolahDataUrl : '';
  const inst1 = config.kopInstansi1?.trim() || '';
  const inst2 = config.kopInstansi2?.trim() || '';
  const alamat = config.kopAlamat?.trim() || '';
  const contactLine = buildKopContactLine(config, options?.extraLine);

  return `
    <table style="width:100%; border:none; border-bottom:3px double #0f172a; margin-bottom:12px;">
      <tr>
        <td style="width:15%; border:none; text-align:center; vertical-align:middle; padding:4px;">
          ${leftLogo ? `<img src="${leftLogo}" style="max-width:64px; max-height:64px;" alt="Logo Dinas" />` : ''}
        </td>
        <td style="width:70%; border:none; text-align:center; vertical-align:middle; padding:4px;">
          ${inst1 ? `<div style="font-size:10.5pt; font-weight:bold; text-transform:uppercase;">${escapeHtmlAttr(inst1)}</div>` : ''}
          ${inst2 ? `<div style="font-size:11pt; font-weight:bold; text-transform:uppercase;">${escapeHtmlAttr(inst2)}</div>` : ''}
          <div style="font-size:13.5pt; font-weight:bold; text-transform:uppercase;">${escapeHtmlAttr(config.namaSekolah)}</div>
          ${alamat ? `<div style="font-size:9pt; color:#334155;">${escapeHtmlAttr(alamat)}</div>` : ''}
          ${contactLine ? `<div style="font-size:8.5pt; color:#475569;">${escapeHtmlAttr(contactLine)}</div>` : ''}
        </td>
        <td style="width:15%; border:none; text-align:center; vertical-align:middle; padding:4px;">
          ${rightLogo ? `<img src="${rightLogo}" style="max-width:64px; max-height:64px;" alt="Logo Sekolah" />` : ''}
        </td>
      </tr>
    </table>
  `;
}
