export type PeruntukanSoal = 'UH' | 'ATS' | 'ASAS' | 'ASAJ' | 'Latihan TKA';

export const PERUNTUKAN_SOAL_OPTIONS: ReadonlyArray<{
  value: PeruntukanSoal;
  shortLabel: string;
  fullLabel: string;
  description: string;
  defaultJumlah: number;
  defaultWaktu: string;
}> = [
  {
    value: 'UH',
    shortLabel: 'UH',
    fullLabel: 'Ulangan Harian (UH / Sumatif Lingkup Materi)',
    description: 'Evaluasi ketercapaian TP pada satu bab atau topik pembelajaran.',
    defaultJumlah: 10,
    defaultWaktu: '40 menit',
  },
  {
    value: 'ATS',
    shortLabel: 'ATS',
    fullLabel: 'Asesmen Tengah Semester (ATS)',
    description: 'Penilaian tengah semester mencakup beberapa bab awal.',
    defaultJumlah: 20,
    defaultWaktu: '60 menit',
  },
  {
    value: 'ASAS',
    shortLabel: 'ASAS',
    fullLabel: 'Asesmen Sumatif Akhir Semester (ASAS)',
    description: 'Penilaian akhir semester mencakup seluruh materi semester berjalan.',
    defaultJumlah: 25,
    defaultWaktu: '90 menit',
  },
  {
    value: 'ASAJ',
    shortLabel: 'ASAJ',
    fullLabel: 'Asesmen Sumatif Akhir Jenjang (ASAJ)',
    description: 'Ujian akhir jenjang SMP Kelas 9 mencakup capaian fase D.',
    defaultJumlah: 30,
    defaultWaktu: '120 menit',
  },
  {
    value: 'Latihan TKA',
    shortLabel: 'Latihan TKA',
    fullLabel: 'Latihan Tes Kemampuan Akademik (TKA / Literasi-Numerasi)',
    description: 'Latihan soal berstandar TKA berbasis stimulus & penalaran HOTS.',
    defaultJumlah: 20,
    defaultWaktu: '90 menit',
  },
];

export const JENIS_SOAL_OPTIONS = [
  {
    value: 'Campuran (Konseptual, Kontekstual & Penalaran HOTS)',
    label: 'Campuran (Konseptual + Kontekstual HOTS)',
  },
  {
    value: 'Soal Literasi & Numerasi Berbasis Stimulus (Standar AKM/TKA)',
    label: 'Literasi & Numerasi Berbasis Stimulus (AKM/TKA)',
  },
  {
    value: 'Soal Konseptual & Penguasaan Materi Kurikulum Merdeka',
    label: 'Konseptual & Penguasaan Materi',
  },
  {
    value: 'Soal Kontekstual Pemecahan Masalah Kehidupan Nyata',
    label: 'Kontekstual & Pemecahan Masalah Nyata',
  },
  {
    value: 'Soal Diagnostik & Asesmen Formatif Cepat',
    label: 'Diagnostik & Formatif',
  },
] as const;

export const BENTUK_SOAL_UJIAN_OPTIONS = [
  {
    value: 'Pilihan Ganda (4 Opsi A, B, C, D)',
    label: 'Pilihan Ganda (4 Opsi A-D)',
  },
  {
    value: 'Pilihan Ganda Kompleks (Multi Jawaban / Benar-Salah)',
    label: 'Pilihan Ganda Kompleks',
  },
  {
    value: 'Uraian / Esai Analitis',
    label: 'Uraian / Esai Analitis',
  },
  {
    value: 'Isian Singkat',
    label: 'Isian Singkat',
  },
  {
    value: 'Menjodohkan',
    label: 'Menjodohkan',
  },
  {
    value: 'Campuran (Pilihan Ganda, Pilihan Ganda Kompleks, Isian Singkat, dan Uraian)',
    label: 'Campuran (PG, PG Kompleks, Isian, Uraian)',
  },
] as const;

export const TINGKAT_KESUKARAN_OPTIONS = [
  {
    value: 'Proporsional Standar (30% Mudah, 50% Sedang, 20% Sulit)',
    label: 'Proporsional Standar (30% Mudah · 50% Sedang · 20% Sulit)',
  },
  {
    value: 'Dominan HOTS / TKA (15% Mudah, 45% Sedang, 40% Sulit)',
    label: 'Dominan HOTS / TKA (15% Mudah · 45% Sedang · 40% Sulit)',
  },
  {
    value: 'Mudah (Level L1 — Pengetahuan & Pemahaman Dasar)',
    label: 'Mudah (L1 — Dasar & Pemahaman)',
  },
  {
    value: 'Sedang (Level L2 — Penerapan & Penalaran Menengah)',
    label: 'Sedang (L2 — Aplikasi & Menengah)',
  },
  {
    value: 'Sulit / HOTS (Level L3 — Analisis, Evaluasi & Kreasi)',
    label: 'Sulit / HOTS (L3 — Analisis & Evaluasi)',
  },
] as const;

export const LEVEL_KOGNITIF_SOAL_OPTIONS = [
  {
    value: 'Merata C1-C6 sesuai tingkat kesukaran (30% C1-C2, 50% C3, 20% C4-C6)',
    label: 'Standar Kurikulum Merdeka (30% C1-C2, 50% C3, 20% C4-C6)',
  },
  {
    value: 'Fokus HOTS (10% C2, 35% C3, 55% C4-C6 Analisis-Evaluasi-Kreasi)',
    label: 'Fokus HOTS Tinggi (Dominan C4 - C6)',
  },
  {
    value: 'Dasar & Aplikasi (50% C1-C2, 40% C3, 10% C4)',
    label: 'Penguatan Konsep & Aplikasi (C1 - C3)',
  },
  {
    value: 'Standar TKA/AKM (Pemahaman Informasi, Aplikasi Konteks, Penalaran/Refleksi)',
    label: 'Standar Literasi-Numerasi TKA (Menemukan, Memahami, Mengevaluasi)',
  },
] as const;

export interface SoalGeneratorFormInput {
  sekolah: string;
  tglBuat: string;
  namaKepsek: string;
  nipKepsek: string;
  namaGuru: string;
  nipGuru: string;
  mapel: string;
  kelasSem: string;
  tahunAjaran: string;
  peruntukan: PeruntukanSoal;
  alokasiWaktu: string;
  materiList: string[];
  autoAiTp: boolean;
  tpInput: string;
  jenisSoal: string;
  bentukSoal: string;
  komposisiBentuk: string;
  jumlahSoal: number;
  tingkatKesukaran: string;
  levelKognitif: string;
  sertakanStimulus: boolean;
  catatanKhusus: string;
}

export interface KisiKisiRow {
  nomorSoal: number;
  materi: string;
  tp: string;
  indikatorSoal: string;
  bentukSoal: string;
  levelKognitif: string;
  tingkatKesukaran: 'Mudah' | 'Sedang' | 'Sulit' | string;
}

export interface GeneratedQuestionItem {
  nomor: number;
  bentuk: string;
  levelKognitif: string;
  tingkatKesukaran: 'Mudah' | 'Sedang' | 'Sulit' | string;
  stimulus?: string;
  pertanyaan: string;
  pilihanGanda?: string[];
  kunciJawaban: string;
  pembahasan: string;
  skorMaksimal: number;
}

export interface ExamScoringBreakdownRow {
  bentukSoal: string;
  jumlahButir: number;
  skorPerButir: string;
  totalSkor: number;
  keterangan: string;
}

export interface ExamEssayRubricRow {
  nomorAtauKriteria: string;
  skorPenuh: string;
  skorSebagian: string;
  skorMinim: string;
  skorMaks: number;
}

export interface GeneratedExamPackage {
  id?: string;
  createdAt?: string;
  identitas: SoalGeneratorFormInput;
  judulUjian: string;
  petunjukUmum: string[];
  kisiKisi: KisiKisiRow[];
  daftarSoal: GeneratedQuestionItem[];
  rubrikPenilaian: {
    totalSkorMaksimal: number;
    rumusNilaiAkhir: string;
    pedomanPerBentuk: ExamScoringBreakdownRow[];
    rubrikUraian: ExamEssayRubricRow[];
    kriteriaKetuntasan: string;
  };
}

export function buildSoalPromptFromSpec(
  input: SoalGeneratorFormInput,
  options?: { forDirectJsonApi?: boolean },
): string {
  const sekolah = input.sekolah.trim() || '[Nama SMP]';
  const tglBuat = input.tglBuat.trim() || '[Tempat, Tanggal Pengesahan]';
  const namaKepsek = input.namaKepsek.trim() || '[Nama Kepala Sekolah]';
  const nipKepsek = input.nipKepsek.trim() || '-';
  const namaGuru = input.namaGuru.trim() || '[Nama Guru Mapel]';
  const nipGuru = input.nipGuru.trim() || '-';
  const mapel = input.mapel;
  const kelasSem = input.kelasSem;
  const tahunAjaran = input.tahunAjaran.trim() || '2026/2027';
  const peruntukanInfo =
    PERUNTUKAN_SOAL_OPTIONS.find((p) => p.value === input.peruntukan)?.fullLabel ?? input.peruntukan;
  const alokasiWaktu = input.alokasiWaktu.trim() || '60 menit';
  const materiText =
    input.materiList.length > 0
      ? input.materiList.join('; ')
      : '[Materi Pokok sesuai Capaian Pembelajaran]';
  const jumlahSoal = Math.max(1, Math.min(40, Number(input.jumlahSoal) || 10));
  const tpInput = input.tpInput.trim();
  const tpSection =
    input.autoAiTp || !tpInput
      ? `* **Tujuan Pembelajaran (TP):** Rumuskan secara otomatis TP yang relevan dan terukur untuk mata pelajaran **${mapel}** (${kelasSem}) berdasarkan cakupan materi: **${materiText}** sesuai Capaian Pembelajaran (CP) Fase D Kurikulum Merdeka terbaru.`
      : `* **Tujuan Pembelajaran (TP) Pilihan Guru (Jadikan dasar langsung penulisan indikator pada Kisi-Kisi dan butir soal):**\n${tpInput}`;

  const komposisiLine = input.komposisiBentuk.trim()
    ? `  * **Komposisi / Rincian Jumlah per Bentuk Soal:** ${input.komposisiBentuk.trim()}\n`
    : '';
  const stimulusLine = input.sertakanStimulus
    ? `* **Stimulus Soal:** Sertakan stimulus kontekstual (teks bacaan singkat, tabel data, skenario kasus, atau dialog) yang relevan sebelum pertanyaan pada soal-soal penalaran/literasi/numerasi.\n`
    : '';
  const catatanLine = input.catatanKhusus.trim()
    ? `* **Catatan / Instruksi Tambahan Guru:** ${input.catatanKhusus.trim()}\n`
    : '';

  const exportStepLine = options?.forDirectJsonApi
    ? `6. **PENYAJIAN DATA TERSTRUKTUR**\n   * Isikan seluruh bagian 1–4 ke dalam properti JSON yang diminta dengan tepat sejumlah **${jumlahSoal} entri kisi-kisi** dan **${jumlahSoal} butir soal lengkap** tanpa disingkat.`
    : `6. **SIAP EKSPOR KE WORD (.DOCX) DAN PDF (.PDF)**\n   * Susun seluruh Kisi-Kisi, Naskah Soal, Kunci Jawaban, Pembahasan, Rubrik Penilaian, dan Blok Tanda Tangan di atas secara rapi tanpa ada soal yang disingkat ("dan seterusnya" DILARANG), serta sediakan file/tautan unduh dalam format **Microsoft Word (.docx)** dan **PDF (.pdf)** siap cetak ukuran A4.`;

  return (
    `Bertindaklah sebagai ahli evaluasi pembelajaran, penulis soal asesmen nasional/TKA, dan pakar Kurikulum Merdeka jenjang SMP/MTs. Buatkan paket asesmen lengkap (Kisi-Kisi, Naskah Soal, Kunci Jawaban, Pembahasan, dan Rubrik Penilaian) berdasarkan spesifikasi berikut:\n\n` +
    `### A. SPESIFIKASI PAKET SOAL\n` +
    `* **Satuan Pendidikan:** ${sekolah}\n` +
    `* **Tahun Ajaran:** ${tahunAjaran}\n` +
    `* **Kepala Sekolah & NIP:** ${namaKepsek} / NIP. ${nipKepsek}\n` +
    `* **Guru Penyusun & NIP:** ${namaGuru} / NIP. ${nipGuru}\n` +
    `* **Tempat & Tanggal Pengesahan (Tanda Tangan Bawah):** ${tglBuat}\n` +
    `* **Mata Pelajaran:** ${mapel}\n` +
    `* **Fase / Kelas / Semester:** ${kelasSem}\n` +
    `* **Peruntukan Soal:** ${peruntukanInfo}\n` +
    `* **Alokasi Waktu Pengerjaan:** ${alokasiWaktu}\n` +
    `* **Cakupan Materi Pokok / Bab:** ${materiText}\n` +
    `${tpSection}\n` +
    `* **Jenis / Karakteristik Soal:** ${input.jenisSoal}\n` +
    `* **Bentuk Soal:** ${input.bentukSoal}\n` +
    komposisiLine +
    `* **Jumlah Total Soal:** ${jumlahSoal} butir soal\n` +
    `* **Tingkat Kesukaran Soal:** ${input.tingkatKesukaran}\n` +
    `* **Distribusi Level Kognitif (Taksonomi Bloom):** ${input.levelKognitif}\n` +
    stimulusLine +
    catatanLine +
    `\n---\n\n` +
    `### B. STRUKTUR OUTPUT WAJIB (DIPISAH PER LEMBARAN)\n` +
    `1. **LEMBAR NASKAH SOAL SISWA (LEMBAR TERPISAH SIAP PRINT & BAGIKAN KE SISWA — ${jumlahSoal} BUTIR)**\n` +
    `   * Cantumkan Header Naskah (**${input.peruntukan} — ${mapel}**), Identitas Sekolah, Kelas/Semester, Tahun Ajaran, Alokasi Waktu, Kolom Nama Siswa / Kelas / No. Absen, dan Petunjuk Umum pengerjaan siswa.\n` +
    `   * Tuliskan seluruh **${jumlahSoal} butir soal** secara berurutan 1 s.d. ${jumlahSoal} tanpa ada yang dilewati atau disingkat, **TANPA** menyertakan label level kognitif/tingkat kesukaran maupun kunci jawaban di lembar soal ini agar siap langsung digandakan untuk siswa.\n` +
    `   * Untuk Pilihan Ganda / PG Kompleks, sertakan opsi jawaban yang logis, homogen, dan tidak ambigu (A, B, C, D atau daftar pernyataan).\n` +
    `   * Sesuaikan kedalaman soal dengan peruntukan **${input.peruntukan}** dan tingkat kesukaran **${input.tingkatKesukaran}**.\n\n` +
    `2. **KISI-KISI PENULISAN SOAL (HALAMAN TERPISAH — ${jumlahSoal} SOAL)**\n` +
    `   * Kolom wajib: **No. Soal | Materi/Bab | Tujuan Pembelajaran (TP) | Indikator Soal | Bentuk Soal | Level Kognitif (C1–C6) | Tingkat Kesukaran (Mudah/Sedang/Sulit)**.\n` +
    `   * Pastikan indikator soal menggunakan kata kerja operasional (KKO) yang terukur.\n\n` +
    `3. **KARTU SOAL (HALAMAN TERPISAH PER NOMOR SOAL)**\n` +
    `   * Sajikan kartu soal memuat: Identitas Mapel/Kelas, Nomor Soal, Bentuk, Level Kognitif, Kesukaran, Materi, TP, Indikator Soal, Rumusan Soal, Kunci Jawaban, dan Skor Maksimal.\n\n` +
    `4. **KUNCI JAWABAN & PEMBAHASAN LENGKAP (HALAMAN TERPISAH)**\n` +
    `   * Sertakan kunci jawaban akurat untuk setiap nomor 1 s.d. ${jumlahSoal} beserta pembahasan / alasan jawaban benar secara ringkas dan edukatif.\n\n` +
    `5. **RUBRIK PENILAIAN & PEDOMAN PENSKORAN**\n` +
    `   * Tabel rincian skor per bentuk soal / per nomor soal sehingga total skor maksimal terukur jelas (skala 100).\n` +
    `   * Rubrik penskoran analitik (skor penuh, skor sebagian, skor minimum) khususnya untuk soal uraian/isian/PG kompleks.\n` +
    `   * Rumus konversi Nilai Akhir dan panduan tindak lanjut/ketuntasan.\n\n` +
    `6. **BLOK PENGESAHAN / TANDA TANGAN (BAGIAN PALING BAWAH PERANGKAT GURU)**\n` +
    `   * Sejajar kiri-kanan: Sisi kiri **Mengetahui, Kepala ${sekolah}** (${namaKepsek} / NIP. ${nipKepsek}), Sisi kanan **${tglBuat}, Guru Mata Pelajaran** (${namaGuru} / NIP. ${nipGuru}).\n\n` +
    `${exportStepLine}`
  );
}
