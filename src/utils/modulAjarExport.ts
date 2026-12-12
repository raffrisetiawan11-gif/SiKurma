import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { SchoolConfig, TeachingModule } from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from './calculations.ts';

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function nl2brHtml(text: string): string {
  return escapeHtml(text).replace(/\n/g, '<br/>');
}

export function exportModulAjarPDF(
  modul: Omit<TeachingModule, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  // Kop Sekolah
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`MODUL AJAR KURIKULUM MERDEKA (FASE D)`, pageWidth / 2, 14, {
    align: 'center',
  });
  doc.setFontSize(11);
  doc.text(config.namaSekolah.toUpperCase(), pageWidth / 2, 19.5, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `${config.npsn ? `NPSN ${config.npsn} · ` : ''}Kelas ${modul.tingkat} · Semester ${modul.semester} · Tahun Ajaran ${modul.tahunAjaran}`,
    pageWidth / 2,
    24.5,
    { align: 'center' },
  );
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(marginX, 27, pageWidth - marginX, 27);

  autoTable(doc, {
    startY: 30,
    head: [['A. INFORMASI UMUM MODUL AJAR', 'KETERANGAN']],
    body: [
      ['Penyusun / Guru Mapel', `${modul.guruNama}${modul.guruNip ? ` (${formatNipLabel(modul.guruNip)})` : ''}`],
      ['Instansi Sekolah', config.namaSekolah],
      ['Jenjang / Fase / Kelas', `SMP / ${modul.fase} / Kelas ${modul.tingkat}`],
      ['Mata Pelajaran', modul.subjectNama],
      ['Topik / Materi Pokok', modul.topikMateri],
      ['Alokasi Waktu', modul.alokasiJp],
      ['Model & Pendekatan', `${modul.modelPembelajaran} (Pembelajaran Mendalam)`],
      ['Kompetensi Awal', modul.kompetensiAwal || '-'],
      [
        'Dimensi Profil Lulusan / Profil Pelajar Pancasila',
        modul.profilPelajarPancasila.length > 0
          ? modul.profilPelajarPancasila.map((p, i) => `${i + 1}. ${p}`).join('\n')
          : '-',
      ],
      ['Sarana, Lingkungan Belajar & Pemanfaatan Digital', modul.saranaPrasarana || '-'],
      ['Target Siswa, Diferensiasi & Kemitraan', modul.targetPesertaDidik || '-'],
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
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: 'bold' },
      1: { cellWidth: pageWidth - marginX * 2 - 55 },
    },
  });

  autoTable(doc, {
    startY: ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40) + 5,
    head: [['B. KOMPONEN INTI', 'URAIAN']],
    body: [
      ['Tujuan Pembelajaran (Fase D)', modul.tujuanPembelajaran],
      ['Pemahaman Bermakna & Prinsip Mendalam', modul.pemahamanBermakna || '-'],
      [
        'Pertanyaan Pemantik',
        modul.pertanyaanPemantik.length > 0
          ? modul.pertanyaanPemantik.map((q, i) => `${i + 1}. ${q}`).join('\n')
          : '-',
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
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: 'bold' },
      1: { cellWidth: pageWidth - marginX * 2 - 55 },
    },
  });

  autoTable(doc, {
    startY: ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40) + 5,
    head: [[`C. KEGIATAN PEMBELAJARAN MENDALAM (${modul.modelPembelajaran.toUpperCase()})`]],
    body: [
      [`1. PENDAHULUAN (Berkesadaran · Bermakna · Menggembirakan)\n${modul.kegiatanPendahuluan}`],
      [`2. KEGIATAN INTI (Memahami · Mengaplikasi · Merefleksi | Sintaks ${modul.modelPembelajaran.toUpperCase()})\n${modul.kegiatanInti}`],
      [`3. PENUTUP (Refleksi Mendalam & Tindak Lanjut)\n${modul.kegiatanPenutup}`],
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
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
  });

  autoTable(doc, {
    startY: ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40) + 5,
    head: [['D. ASESMEN, RUBRIK PENILAIAN & KKTP', 'DESKRIPSI']],
    body: [
      ['Asesmen Diagnostik', modul.asesmenDiagnostik || '-'],
      ['Asesmen Formatif', modul.asesmenFormatif || '-'],
      ['Asesmen Sumatif', modul.asesmenSumatif || '-'],
      ['Rubrik Penilaian', modul.rubrikPenilaian || '-'],
      ['KKTP & Tindak Lanjut', modul.kktpDeskripsi || '-'],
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
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold' },
      1: { cellWidth: pageWidth - marginX * 2 - 46 },
    },
  });

  autoTable(doc, {
    startY: ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40) + 5,
    head: [[`E. LEMBAR KERJA PESERTA DIDIK (LKPD): ${modul.lkpdJudul || modul.topikMateri}`]],
    body: [
      [`Identitas Siswa / Kelompok:\nNama: ....................................................   Kelas: VII / VIII / IX   Kelompok: ......\n\nPetunjuk Pengerjaan:\n${modul.lkpdPetunjuk || '-'}`],
      [`Aktivitas & Tugas LKPD:\n${modul.lkpdTugas || '-'}`],
    ],
    margin: { left: marginX, right: marginX, bottom: 16 },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
  });

  const lastY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40;
  let sigY = lastY + 10;
  if (sigY + 36 > pageHeight - 12) {
    doc.addPage();
    sigY = 22;
  }

  const leftX = marginX + 6;
  const rightX = pageWidth - marginX - 65;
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
  doc.text(modul.guruNama || '-', rightX, nameY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(formatNipLabel(config.nipKepalaSekolah), leftX, nameY + 4.2);
  doc.text(formatNipLabel(modul.guruNip), rightX, nameY + 4.2);

  const cleanFileTopic = modul.topikMateri
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 40);
  doc.save(`Modul_Ajar_Kls${modul.tingkat}_${cleanFileTopic || 'FaseD'}.pdf`);
}

export function exportModulAjarWord(
  modul: Omit<TeachingModule, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>,
  config: SchoolConfig,
): void {
  const placeDate = `${config.kota ? `${config.kota}, ` : ''}${formatPrintDateDMY()}`;
  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>Modul Ajar ${escapeHtml(modul.topikMateri)}</title>
<style>
  body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: #111827; line-height: 1.45; margin: 24px; }
  h1 { font-size: 14pt; text-align: center; margin: 0; text-transform: uppercase; }
  h2 { font-size: 12pt; text-align: center; margin: 4px 0 2px; text-transform: uppercase; }
  .subhead { text-align: center; font-size: 10pt; color: #374151; margin-bottom: 10px; }
  hr.kop { border: 0; border-top: 2px solid #111827; margin: 8px 0 14px; }
  h3 { font-size: 11.5pt; background: #f1f5f9; padding: 6px 10px; border: 1px solid #cbd5e1; margin: 16px 0 8px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th, td { border: 1px solid #94a3b8; padding: 6px 8px; vertical-align: top; text-align: left; font-size: 10.5pt; }
  th { background: #f8fafc; width: 28%; }
  .box { border: 1px solid #94a3b8; padding: 8px 10px; margin-bottom: 10px; }
  .sig-table td { border: none; padding-top: 18px; width: 50%; }
</style>
</head>
<body>
  <h1>MODUL AJAR KURIKULUM MERDEKA (${escapeHtml(modul.fase.toUpperCase())})</h1>
  <h2>${escapeHtml(config.namaSekolah)}</h2>
  <div class="subhead">
    ${config.npsn ? `NPSN: ${escapeHtml(config.npsn)} &middot; ` : ''}Kelas ${escapeHtml(modul.tingkat)} &middot; Semester ${escapeHtml(modul.semester)} &middot; Tahun Ajaran ${escapeHtml(modul.tahunAjaran)}
  </div>
  <hr class="kop" />

  <h3>A. INFORMASI UMUM</h3>
  <table>
    <tr><th>Penyusun / Guru Mapel</th><td>${escapeHtml(modul.guruNama)}${modul.guruNip ? ` (${escapeHtml(formatNipLabel(modul.guruNip))})` : ''}</td></tr>
    <tr><th>Instansi</th><td>${escapeHtml(config.namaSekolah)}</td></tr>
    <tr><th>Jenjang / Fase / Kelas</th><td>SMP / ${escapeHtml(modul.fase)} / Kelas ${escapeHtml(modul.tingkat)}</td></tr>
    <tr><th>Mata Pelajaran</th><td>${escapeHtml(modul.subjectNama)}</td></tr>
    <tr><th>Topik / Materi Pokok</th><td>${escapeHtml(modul.topikMateri)}</td></tr>
    <tr><th>Alokasi Waktu</th><td>${escapeHtml(modul.alokasiJp)}</td></tr>
    <tr><th>Model &amp; Pendekatan</th><td>${escapeHtml(modul.modelPembelajaran)} (Pembelajaran Mendalam)</td></tr>
    <tr><th>Kompetensi Awal</th><td>${nl2brHtml(modul.kompetensiAwal || '-')}</td></tr>
    <tr><th>Dimensi Profil Lulusan / Profil Pelajar Pancasila</th><td>${modul.profilPelajarPancasila.map((p, i) => `${i + 1}. ${escapeHtml(p)}`).join('<br/>') || '-'}</td></tr>
    <tr><th>Sarana, Lingkungan Belajar &amp; Digital</th><td>${nl2brHtml(modul.saranaPrasarana || '-')}</td></tr>
    <tr><th>Target Siswa, Diferensiasi &amp; Kemitraan</th><td>${nl2brHtml(modul.targetPesertaDidik || '-')}</td></tr>
  </table>

  <h3>B. KOMPONEN INTI</h3>
  <table>
    <tr><th>Tujuan Pembelajaran</th><td>${nl2brHtml(modul.tujuanPembelajaran)}</td></tr>
    <tr><th>Pemahaman Bermakna &amp; Prinsip Mendalam</th><td>${nl2brHtml(modul.pemahamanBermakna || '-')}</td></tr>
    <tr><th>Pertanyaan Pemantik</th><td>${modul.pertanyaanPemantik.map((q, i) => `${i + 1}. ${escapeHtml(q)}`).join('<br/>') || '-'}</td></tr>
  </table>

  <h3>C. KEGIATAN PEMBELAJARAN MENDALAM (${escapeHtml(modul.modelPembelajaran)})</h3>
  <div class="box"><strong>1. Pendahuluan (Berkesadaran · Bermakna · Menggembirakan)</strong><br/>${nl2brHtml(modul.kegiatanPendahuluan)}</div>
  <div class="box"><strong>2. Kegiatan Inti (Memahami · Mengaplikasi · Merefleksi | Sintaks ${escapeHtml(modul.modelPembelajaran)})</strong><br/>${nl2brHtml(modul.kegiatanInti)}</div>
  <div class="box"><strong>3. Penutup (Refleksi Mendalam &amp; Tindak Lanjut)</strong><br/>${nl2brHtml(modul.kegiatanPenutup)}</div>

  <h3>D. ASESMEN, RUBRIK PENILAIAN &amp; KKTP</h3>
  <table>
    <tr><th>Asesmen Diagnostik</th><td>${nl2brHtml(modul.asesmenDiagnostik || '-')}</td></tr>
    <tr><th>Asesmen Formatif</th><td>${nl2brHtml(modul.asesmenFormatif || '-')}</td></tr>
    <tr><th>Asesmen Sumatif</th><td>${nl2brHtml(modul.asesmenSumatif || '-')}</td></tr>
    <tr><th>Rubrik Penilaian</th><td>${nl2brHtml(modul.rubrikPenilaian || '-')}</td></tr>
    <tr><th>KKTP &amp; Tindak Lanjut</th><td>${nl2brHtml(modul.kktpDeskripsi || '-')}</td></tr>
  </table>

  <h3>E. LEMBAR KERJA PESERTA DIDIK (LKPD): ${escapeHtml(modul.lkpdJudul || modul.topikMateri)}</h3>
  <div class="box">
    <strong>Identitas Siswa / Kelompok:</strong><br/>
    Nama Lengkap: ............................................................ &nbsp;&nbsp; Kelas: .......... &nbsp;&nbsp; Kelompok: ......<br/><br/>
    <strong>Petunjuk Pengerjaan:</strong><br/>${nl2brHtml(modul.lkpdPetunjuk || '-')}
  </div>
  <div class="box">
    <strong>Aktivitas &amp; Pertanyaan LKPD:</strong><br/>${nl2brHtml(modul.lkpdTugas || '-')}
  </div>

  <table class="sig-table">
    <tr>
      <td>
        Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/>
        <strong><u>${escapeHtml(config.kepalaSekolah || '-')}</u></strong><br/>
        ${escapeHtml(formatNipLabel(config.nipKepalaSekolah))}
      </td>
      <td>
        ${escapeHtml(placeDate)}<br/>Guru Mata Pelajaran<br/><br/><br/><br/>
        <strong><u>${escapeHtml(modul.guruNama || '-')}</u></strong><br/>
        ${escapeHtml(formatNipLabel(modul.guruNip))}
      </td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const cleanTopic = modul.topikMateri
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 40);
  a.href = url;
  a.download = `Modul_Ajar_Kls${modul.tingkat}_${cleanTopic || 'FaseD'}.doc`;
  a.click();
  URL.revokeObjectURL(url);
}
