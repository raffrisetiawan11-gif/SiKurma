import type {
  AtpDistribusiItem,
  CoverAccentColor,
  CoverImagePresetKey,
  CoverLayoutTheme,
  CpAtpKktpPlan,
  CpElemenItem,
  KktpIntervalBand,
  KktpMethodType,
  SchoolConfig,
  Subject,
  TeacherCoverConfig,
  TimetableSubjectLoad,
} from '../types/curriculum.ts';
import {
  buildDefaultAtpFromKurikulum,
  createDefaultSemesterWeekConfig,
  getSubjectCpSpec,
  inferSubjectDefaultJp,
} from './protaPromesData.ts';

export interface CoverImagePreset {
  key: Exclude<CoverImagePresetKey, 'custom' | 'none'>;
  label: string;
  description: string;
  src: string;
}

export const COVER_IMAGE_PRESETS: CoverImagePreset[] = [
  {
    key: 'akademik_nusantara',
    label: 'Akademik Nusantara',
    description: 'Buku terbuka, kompas, bola dunia, dan motif batik modern.',
    src: '/src/assets/images/cover_akademik_nusantara_1797560720005.jpg',
  },
  {
    key: 'sains_inovasi',
    label: 'Sains & STEM',
    description: 'Mikroskop geometris, daun botani, orbit atom, dan mistar ukur.',
    src: '/src/assets/images/cover_sains_inovasi_1797560719891.jpg',
  },
  {
    key: 'literasi_klasik',
    label: 'Literasi & Humaniora',
    description: 'Tumpukan buku, pena klasik, dan bingkai daun zaitun akademik.',
    src: '/src/assets/images/cover_literasi_klasik_1797560720543.jpg',
  },
  {
    key: 'kreatif_merdeka',
    label: 'Merdeka Kreatif',
    description: 'Burung origami bangkit dari lembaran buku belajar aktif.',
    src: '/src/assets/images/cover_kreatif_merdeka_1797560722722.jpg',
  },
];

export const COVER_THEME_OPTIONS: Array<{
  id: CoverLayoutTheme;
  label: string;
  desc: string;
}> = [
  {
    id: 'klasik_bingkai',
    label: 'Klasik Berbingkai',
    desc: 'Bingkai ganda formal dengan gambar di tengah halaman.',
  },
  {
    id: 'modern_split',
    label: 'Modern Pita Sisi',
    desc: 'Pita warna vertikal di sisi kiri dengan kartu identitas bersih.',
  },
  {
    id: 'editorial_kanvas',
    label: 'Editorial Akademik',
    desc: 'Header blok penuh di atas dengan tata letak simetris.',
  },
  {
    id: 'nusantara_formal',
    label: 'Portofolio Sekolah',
    desc: 'Garis tepi elegan, badge kurikulum, dan blok pengesahan bawah.',
  },
];

export const COVER_ACCENT_PALETTES: Record<
  CoverAccentColor,
  {
    label: string;
    primaryHex: string;
    secondaryHex: string;
    softHex: string;
    borderHex: string;
    rgb: [number, number, number];
    softRgb: [number, number, number];
  }
> = {
  teal: {
    label: 'Teal Kurikulum',
    primaryHex: '#0F766E',
    secondaryHex: '#0E7490',
    softHex: '#F0FDFA',
    borderHex: '#99F6E4',
    rgb: [15, 118, 110],
    softRgb: [240, 253, 250],
  },
  navy: {
    label: 'Biru Akademik',
    primaryHex: '#1E3A8A',
    secondaryHex: '#0369A1',
    softHex: '#EFF6FF',
    borderHex: '#BFDBFE',
    rgb: [30, 58, 138],
    softRgb: [239, 246, 255],
  },
  emerald: {
    label: 'Hijau Zamrud',
    primaryHex: '#047857',
    secondaryHex: '#059669',
    softHex: '#ECFDF5',
    borderHex: '#A7F3D0',
    rgb: [4, 120, 87],
    softRgb: [236, 253, 245],
  },
  amber: {
    label: 'Emas Klasik',
    primaryHex: '#B45309',
    secondaryHex: '#92400E',
    softHex: '#FFFBEB',
    borderHex: '#FDE68A',
    rgb: [180, 83, 9],
    softRgb: [255, 251, 235],
  },
  rose: {
    label: 'Merah Marun',
    primaryHex: '#9F1239',
    secondaryHex: '#BE123C',
    softHex: '#FFF1F2',
    borderHex: '#FECDD3',
    rgb: [159, 18, 57],
    softRgb: [255, 241, 242],
  },
  slate: {
    label: 'Grafit Formal',
    primaryHex: '#1E293B',
    secondaryHex: '#334155',
    softHex: '#F8FAFC',
    borderHex: '#CBD5E1',
    rgb: [30, 41, 59],
    softRgb: [248, 250, 252],
  },
};

export function resolveCoverImageSrc(cover: Pick<TeacherCoverConfig, 'imageKey' | 'customImageDataUrl'>): string {
  if (cover.imageKey === 'none') return '';
  if (cover.imageKey === 'custom') {
    return /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(cover.customImageDataUrl ?? '')
      ? cover.customImageDataUrl
      : '';
  }
  const preset = COVER_IMAGE_PRESETS.find((p) => p.key === cover.imageKey);
  return preset?.src ?? COVER_IMAGE_PRESETS[0].src;
}

export function inferCoverImageForSubject(
  subjectNama: string,
): Exclude<CoverImagePresetKey, 'custom' | 'none'> {
  const lower = subjectNama.toLowerCase();
  if (
    lower.includes('ipa') ||
    lower.includes('alam') ||
    lower.includes('matematika') ||
    lower.includes('informatika') ||
    lower.includes('tik')
  ) {
    return 'sains_inovasi';
  }
  if (
    lower.includes('bahasa') ||
    lower.includes('ips') ||
    lower.includes('sosial') ||
    lower.includes('pancasila') ||
    lower.includes('agama')
  ) {
    return 'literasi_klasik';
  }
  if (lower.includes('seni') || lower.includes('pjok') || lower.includes('olahraga')) {
    return 'kreatif_merdeka';
  }
  return 'akademik_nusantara';
}

export function buildDefaultKktpIntervals(threshold = 75): KktpIntervalBand[] {
  const clean = Math.max(40, Math.min(95, Math.round(Number(threshold) || 75)));
  const lowEnd = Math.max(20, clean - 30);
  const midStart = lowEnd + 1;
  const midEnd = clean - 1;
  const highEnd = Math.min(99, clean + Math.round((100 - clean) * 0.55));
  const topStart = highEnd + 1;

  return [
    {
      id: 'int_1',
      rentang: `0 - ${lowEnd}`,
      predikat: 'Perlu Bimbingan',
      tuntas: false,
      tindakLanjut:
        'Belum mencapai ketuntasan. Wajib mengikuti remedial terstruktur pada kompetensi dasar yang belum dikuasai.',
    },
    {
      id: 'int_2',
      rentang: `${midStart} - ${midEnd}`,
      predikat: 'Cukup (Belum Tuntas)',
      tuntas: false,
      tindakLanjut:
        'Mendekati batas ketuntasan. Diberikan pendampingan khusus dan remedial pada bagian indikator tertentu.',
    },
    {
      id: 'int_3',
      rentang: `${clean} - ${highEnd}`,
      predikat: 'Baik (Tuntas)',
      tuntas: true,
      tindakLanjut:
        'Sudah mencapai ketuntasan tujuan pembelajaran. Tidak perlu remedial dan siap melanjutkan materi berikutnya.',
    },
    {
      id: 'int_4',
      rentang: `${topStart} - 100`,
      predikat: 'Sangat Baik (Tuntas)',
      tuntas: true,
      tindakLanjut:
        'Melampaui ketuntasan dengan pemahaman mendalam. Diberikan program pengayaan atau proyek tantangan.',
    },
  ];
}

export function buildDefaultCpElemen(subjectNama: string): CpElemenItem[] {
  const spec = getSubjectCpSpec(subjectNama);
  return spec.elemen.map((el, idx) => ({
    id: `cp_el_${idx + 1}`,
    nama: el.nama,
    deskripsi: el.deskripsi,
  }));
}

export function buildDefaultAtpDistribusi(params: {
  subject: Subject;
  tingkat: '7' | '8' | '9';
  timetableLoads?: TimetableSubjectLoad[];
}): AtpDistribusiItem[] {
  const jpPerMinggu = inferSubjectDefaultJp(params.subject, params.timetableLoads);
  const ganjilConfig = createDefaultSemesterWeekConfig('Ganjil', jpPerMinggu);
  const genapConfig = createDefaultSemesterWeekConfig('Genap', jpPerMinggu);

  const protaItems = buildDefaultAtpFromKurikulum({
    subjectNama: params.subject.nama,
    tingkat: params.tingkat,
    ganjilConfig,
    genapConfig,
  });

  return protaItems.map((item) => {
    const shortTopic = item.materiPokok || item.kodeTp;
    return {
      id: item.id,
      elemenCp: item.elemenCp,
      semester: item.semester,
      kodeTp: item.kodeTp,
      tujuanPembelajaran: item.tujuanPembelajaran,
      materiPokok: item.materiPokok,
      alokasiJp: item.alokasiJp,
      profilLulusan: item.profilLulusan,
      kktpIndikator: `Peserta didik mampu menguasai, menjelaskan konsep inti, dan menyelesaikan latihan/praktik pada materi ${shortTopic} minimal memenuhi kategori Baik.`,
      rubrikPerluBimbingan: `Belum mampu mengidentifikasi konsep dasar ${shortTopic} secara mandiri dan masih memerlukan bimbingan penuh.`,
      rubrikCukup: `Mampu menyebutkan konsep dasar ${shortTopic}, namun masih terdapat kekeliruan saat menerapkan dalam latihan.`,
      rubrikBaik: `Mampu menjelaskan konsep dan menerapkan materi ${shortTopic} secara tepat pada sebagian besar konteks soal/praktik.`,
      rubrikSangatBaik: `Mampu menganalisis, menerapkan, serta mengomunikasikan materi ${shortTopic} secara runtut, kritis, dan mandiri.`,
    };
  });
}

export function buildDefaultCoverConfig(params: {
  subject: Subject;
  tingkat: '7' | '8' | '9';
  config: SchoolConfig;
}): TeacherCoverConfig {
  const instansiParts = [params.config.kopInstansi1, params.config.kopInstansi2]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);

  return {
    judulUtama: 'PERANGKAT PEMBELAJARAN KURIKULUM MERDEKA',
    subJudul:
      'Capaian Pembelajaran (CP), Distribusi Alur Tujuan Pembelajaran (ATP), Alokasi JP & KKTP',
    namaInstansi: instansiParts.join(' — ') || 'DINAS PENDIDIKAN DAN KEBUDAYAAN',
    namaSekolah: params.config.namaSekolah || 'SMP NEGERI',
    fase: params.config.faseDefault || 'Fase D',
    semesterLabel: 'Semester Ganjil & Genap',
    tahunAjaran: params.config.tahunAjaran || '2026/2027',
    kota: params.config.kota || '',
    kepalaSekolah: params.config.kepalaSekolah || '-',
    nipKepalaSekolah: params.config.nipKepalaSekolah || '',
    theme: 'klasik_bingkai',
    accentColor: 'teal',
    imageKey: inferCoverImageForSubject(params.subject.nama),
    customImageDataUrl: '',
    catatanCover:
      'Disusun sesuai Capaian Pembelajaran Fase D terbaru (Kepka BSKAP No. 032/H/KR/2024).',
    showKopLogos: true,
  };
}

export function createNewCpAtpKktpDraft(params: {
  subject: Subject;
  tingkat: '7' | '8' | '9';
  config: SchoolConfig;
  guruUid: string;
  guruNama: string;
  guruNip: string;
  timetableLoads?: TimetableSubjectLoad[];
}): Omit<CpAtpKktpPlan, 'id' | 'createdAt' | 'updatedAt'> {
  const spec = getSubjectCpSpec(params.subject.nama);
  const kktpThreshold = Math.max(
    40,
    Math.min(95, Math.round(Number(params.subject.kktp) || 75)),
  );

  return {
    subjectId: params.subject.id,
    subjectNama: params.subject.nama,
    tingkat: params.tingkat,
    fase: params.config.faseDefault || 'Fase D',
    tahunAjaran: params.config.tahunAjaran || '2026/2027',
    referensiRegulasi: spec.referensiRegulasi,
    cpElemen: buildDefaultCpElemen(params.subject.nama),
    atpItems: buildDefaultAtpDistribusi({
      subject: params.subject,
      tingkat: params.tingkat,
      timetableLoads: params.timetableLoads,
    }),
    kktpThreshold,
    kktpMethod: 'interval_nilai',
    kktpIntervals: buildDefaultKktpIntervals(kktpThreshold),
    cover: buildDefaultCoverConfig({
      subject: params.subject,
      tingkat: params.tingkat,
      config: params.config,
    }),
    guruUid: params.guruUid,
    guruNama: params.guruNama,
    guruNip: params.guruNip,
  };
}

// =============================================================================
// Sanitizers (used both in UI & firestoreSync.ts)
// =============================================================================

export function sanitizeCpElemenList(raw: unknown): CpElemenItem[] {
  if (!Array.isArray(raw)) return [];
  const items: CpElemenItem[] = [];
  for (let i = 0; i < Math.min(20, raw.length); i++) {
    const r = raw[i];
    if (!r || typeof r !== 'object') continue;
    const obj = r as Record<string, unknown>;
    const nama = String(obj.nama ?? '').trim().slice(0, 140);
    const deskripsi = String(obj.deskripsi ?? '').trim().slice(0, 3000);
    if (!nama && !deskripsi) continue;
    items.push({
      id:
        String(obj.id ?? `cp_el_${i + 1}`)
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 64) || `cp_el_${i + 1}`,
      nama: nama || `Elemen ${i + 1}`,
      deskripsi,
    });
  }
  return items;
}

export function sanitizeAtpDistribusiItems(raw: unknown): AtpDistribusiItem[] {
  if (!Array.isArray(raw)) return [];
  const items: AtpDistribusiItem[] = [];
  for (let i = 0; i < Math.min(80, raw.length); i++) {
    const r = raw[i];
    if (!r || typeof r !== 'object') continue;
    const obj = r as Record<string, unknown>;
    items.push({
      id:
        String(obj.id ?? `atp_${i + 1}`)
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 64) || `atp_${i + 1}`,
      elemenCp: String(obj.elemenCp ?? '').trim().slice(0, 140),
      semester: obj.semester === 'Genap' ? 'Genap' : 'Ganjil',
      kodeTp: String(obj.kodeTp ?? `TP.${i + 1}`).trim().slice(0, 40) || `TP.${i + 1}`,
      tujuanPembelajaran: String(obj.tujuanPembelajaran ?? '').trim().slice(0, 1000),
      materiPokok: String(obj.materiPokok ?? '').trim().slice(0, 240),
      alokasiJp: Math.max(1, Math.min(60, Math.round(Number(obj.alokasiJp) || 2))),
      profilLulusan: String(obj.profilLulusan ?? '').trim().slice(0, 200),
      kktpIndikator: String(obj.kktpIndikator ?? '').trim().slice(0, 500),
      rubrikPerluBimbingan: String(obj.rubrikPerluBimbingan ?? '').trim().slice(0, 400),
      rubrikCukup: String(obj.rubrikCukup ?? '').trim().slice(0, 400),
      rubrikBaik: String(obj.rubrikBaik ?? '').trim().slice(0, 400),
      rubrikSangatBaik: String(obj.rubrikSangatBaik ?? '').trim().slice(0, 400),
    });
  }
  return items;
}

export function sanitizeKktpIntervals(raw: unknown, fallbackThreshold = 75): KktpIntervalBand[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return buildDefaultKktpIntervals(fallbackThreshold);
  }
  const items: KktpIntervalBand[] = [];
  for (let i = 0; i < Math.min(10, raw.length); i++) {
    const r = raw[i];
    if (!r || typeof r !== 'object') continue;
    const obj = r as Record<string, unknown>;
    items.push({
      id:
        String(obj.id ?? `int_${i + 1}`)
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 40) || `int_${i + 1}`,
      rentang: String(obj.rentang ?? '').trim().slice(0, 40),
      predikat: String(obj.predikat ?? '').trim().slice(0, 80),
      tuntas: Boolean(obj.tuntas),
      tindakLanjut: String(obj.tindakLanjut ?? '').trim().slice(0, 400),
    });
  }
  return items.length > 0 ? items : buildDefaultKktpIntervals(fallbackThreshold);
}

export function sanitizeKktpMethod(raw: unknown): KktpMethodType {
  if (raw === 'rubrik_4_level' || raw === 'deskripsi_kriteria') return raw;
  return 'interval_nilai';
}

export function sanitizeTeacherCoverConfig(
  raw: unknown,
  fallback?: Partial<TeacherCoverConfig>,
): TeacherCoverConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const validTheme: CoverLayoutTheme =
    obj.theme === 'modern_split' ||
    obj.theme === 'editorial_kanvas' ||
    obj.theme === 'nusantara_formal'
      ? obj.theme
      : 'klasik_bingkai';
  const validAccent: CoverAccentColor =
    obj.accentColor === 'navy' ||
    obj.accentColor === 'emerald' ||
    obj.accentColor === 'amber' ||
    obj.accentColor === 'rose' ||
    obj.accentColor === 'slate'
      ? obj.accentColor
      : 'teal';
  const validImgKey: CoverImagePresetKey =
    obj.imageKey === 'sains_inovasi' ||
    obj.imageKey === 'literasi_klasik' ||
    obj.imageKey === 'kreatif_merdeka' ||
    obj.imageKey === 'custom' ||
    obj.imageKey === 'none'
      ? obj.imageKey
      : 'akademik_nusantara';

  const rawCustom = typeof obj.customImageDataUrl === 'string' ? obj.customImageDataUrl.trim() : '';
  const cleanCustom =
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawCustom) &&
    rawCustom.length <= 180000
      ? rawCustom
      : '';

  return {
    judulUtama:
      String(obj.judulUtama ?? fallback?.judulUtama ?? 'PERANGKAT PEMBELAJARAN KURIKULUM MERDEKA')
        .trim()
        .slice(0, 140) || 'PERANGKAT PEMBELAJARAN KURIKULUM MERDEKA',
    subJudul: String(
      obj.subJudul ??
        fallback?.subJudul ??
        'Capaian Pembelajaran (CP), Distribusi ATP & JP, serta KKTP',
    )
      .trim()
      .slice(0, 220),
    namaInstansi: String(obj.namaInstansi ?? fallback?.namaInstansi ?? '')
      .trim()
      .slice(0, 160),
    namaSekolah: String(obj.namaSekolah ?? fallback?.namaSekolah ?? '')
      .trim()
      .slice(0, 140),
    fase: String(obj.fase ?? fallback?.fase ?? 'Fase D').trim().slice(0, 30) || 'Fase D',
    semesterLabel:
      String(obj.semesterLabel ?? fallback?.semesterLabel ?? 'Semester Ganjil & Genap')
        .trim()
        .slice(0, 60) || 'Semester Ganjil & Genap',
    tahunAjaran:
      String(obj.tahunAjaran ?? fallback?.tahunAjaran ?? '2026/2027')
        .trim()
        .slice(0, 30) || '2026/2027',
    kota: String(obj.kota ?? fallback?.kota ?? '').trim().slice(0, 80),
    kepalaSekolah: String(obj.kepalaSekolah ?? fallback?.kepalaSekolah ?? '').trim().slice(0, 120),
    nipKepalaSekolah: String(obj.nipKepalaSekolah ?? fallback?.nipKepalaSekolah ?? '')
      .trim()
      .slice(0, 40),
    theme: validTheme,
    accentColor: validAccent,
    imageKey: validImgKey === 'custom' && !cleanCustom ? 'akademik_nusantara' : validImgKey,
    customImageDataUrl: cleanCustom,
    catatanCover: String(obj.catatanCover ?? fallback?.catatanCover ?? '').trim().slice(0, 260),
    showKopLogos: obj.showKopLogos !== false,
  };
}

export async function compressCoverImageFile(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (file.type && !allowed.includes(file.type.toLowerCase())) {
    throw new Error('Gunakan gambar berformat PNG, JPG, atau WebP untuk ilustrasi cover.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran file gambar maksimal 10 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar cover.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File gambar tidak valid atau rusak.'));
    el.src = rawDataUrl;
  });

  const w0 = img.naturalWidth || img.width || 600;
  const h0 = img.naturalHeight || img.height || 450;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');

  const maxLimit = 165000;
  for (const maxDim of [720, 560, 420, 320]) {
    const scale = Math.min(1, maxDim / Math.max(w0, h0));
    const w = Math.max(120, Math.round(w0 * scale));
    const h = Math.max(90, Math.round(h0 * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    for (const q of [0.82, 0.72, 0.6]) {
      const jpg = canvas.toDataURL('image/jpeg', q);
      if (jpg.length <= maxLimit) return jpg;
    }
  }

  throw new Error('Gambar cover masih terlalu besar setelah dikompresi. Gunakan gambar lain.');
}
