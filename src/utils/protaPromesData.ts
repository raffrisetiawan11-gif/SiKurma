import type {
  EffectiveWeekMonth,
  ProtaAtpItem,
  ProtaPromesPlan,
  SemesterWeekConfig,
  Subject,
} from '../types/curriculum.ts';
import {
  KURIKULUM_DATA,
  matchMapelOptionFromSubjectName,
  type MapelOption,
} from './modulCurriculumData.ts';

export interface SubjectCpSpec {
  mapel: MapelOption;
  referensiRegulasi: string;
  elemen: Array<{ nama: string; deskripsi: string }>;
  defaultJpPerMinggu: number;
  defaultDpl: string;
}

export const SUBJECT_CP_FASE_D: Record<MapelOption, SubjectCpSpec> = {
  'Bahasa Indonesia': {
    mapel: 'Bahasa Indonesia',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 6,
    defaultDpl: 'Penalaran Kritis, Komunikasi, Kreativitas',
    elemen: [
      {
        nama: 'Menyimak',
        deskripsi:
          'Menganalisis dan memaknai informasi berupa gagasan, pikiran, perasaan, pandangan, arahan, atau pesan yang tepat dari berbagai tipe teks audiovisual dan aural (monolog, dialog, dan gelar wicara).',
      },
      {
        nama: 'Membaca dan Memirsa',
        deskripsi:
          'Memahami informasi berupa gagasan, pikiran, pandangan, arahan, atau pesan dari teks deskripsi, narasi, puisi, eksplanasi, dan eksposisi serta menginterpretasi informasi tersurat dan tersirat.',
      },
      {
        nama: 'Berbicara dan Mempresentasikan',
        deskripsi:
          'Menyampaikan gagasan, pikiran, pandangan, arahan, atau pesan untuk tujuan pengajuan usul, pemecahan masalah, dan pemberian solusi secara lisan dalam bentuk monolog dan dialog logis, kritis, dan kreatif.',
      },
      {
        nama: 'Menulis',
        deskripsi:
          'Menulis gagasan, pikiran, pandangan, arahan, atau pesan tertulis untuk berbagai tujuan secara logis, kritis, dan kreatif dengan memperhatikan struktur dan kaidah kebahasaan teks.',
      },
    ],
  },
  Matematika: {
    mapel: 'Matematika',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 5,
    defaultDpl: 'Penalaran Kritis, Kreativitas, Kemandirian',
    elemen: [
      {
        nama: 'Bilangan',
        deskripsi:
          'Membaca, menulis, membandingkan, serta melakukan operasi aritmetika pada bilangan bulat, rasional, desimal, bilangan berpangkat, bentuk akar, dan menyelesaikan masalah aritmetika sosial.',
      },
      {
        nama: 'Aljabar',
        deskripsi:
          'Menyatakan suatu situasi ke dalam bentuk aljabar, menyelesaikan persamaan dan pertidaksamaan linear satu variabel, sistem persamaan linear dua variabel, relasi, dan fungsi linear.',
      },
      {
        nama: 'Pengukuran & Geometri',
        deskripsi:
          'Menjelaskan cara menentukan luas lingkaran, luas permukaan dan volume bangun ruang sisi datar serta sisi lengkung, hubungan sudut, teorema Pythagoras, kekongruenan, kesebangunan, dan transformasi geometri.',
      },
      {
        nama: 'Analisis Data dan Peluang',
        deskripsi:
          'Merumuskan pertanyaan, mengumpulkan, menyajikan, dan menganalisis data (diagram, pemusatan, penyebaran data), serta menentukan peluang empirik dan teoretik suatu kejadian sederhana.',
      },
    ],
  },
  'Bahasa Inggris': {
    mapel: 'Bahasa Inggris',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 4,
    defaultDpl: 'Komunikasi, Kolaborasi, Penalaran Kritis',
    elemen: [
      {
        nama: 'Menyimak – Berbicara',
        deskripsi:
          'Menggunakan bahasa Inggris untuk berinteraksi dan saling bertukar ide, pengalaman, minat, pendapat, dan pandangan dengan guru, teman sebaya, dan orang lain dalam konteks familiar formal maupun informal.',
      },
      {
        nama: 'Membaca – Memirsa',
        deskripsi:
          'Membaca dan merespons teks familiar dan tidak familiar yang mengandung struktur dan kosakata yang telah dipelajari (deskriptif, prosedur, recount, naratif, report) secara mandiri untuk menemukan ide utama dan informasi rinci.',
      },
      {
        nama: 'Menulis – Mempresentasikan',
        deskripsi:
          'Mengomunikasikan ide dan pengalaman melalui paragraf sederhana dan terstruktur, menunjukkan perkembangan dalam penggunaan kosakata spesifik dan struktur kalimat sederhana dalam berbagai jenis teks.',
      },
    ],
  },
  'Ilmu Pengetahuan Alam (IPA)': {
    mapel: 'Ilmu Pengetahuan Alam (IPA)',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 5,
    defaultDpl: 'Penalaran Kritis, Kreativitas, Kesehatan',
    elemen: [
      {
        nama: 'Pemahaman IPA',
        deskripsi:
          'Melakukan pengukuran aspek fisis objek sehari-hari, memahami sifat fisika/kimia zat, klasifikasi makhluk hidup, interaksi ekosistem, gerak dan gaya, usaha-energi, sistem organ tubuh manusia, pewarisan sifat, bioteknologi, listrik-magnet, serta bumi dan tata surya.',
      },
      {
        nama: 'Keterampilan Proses',
        deskripsi:
          'Mengamati, mempertanyakan dan memprediksi, merencanakan dan melakukan penyelidikan ilmiah, memproses dan menganalisis data, mengevaluasi dan merefleksi, serta mengomunikasikan hasil penyelidikan secara ilmiah.',
      },
    ],
  },
  'Ilmu Pengetahuan Sosial (IPS)': {
    mapel: 'Ilmu Pengetahuan Sosial (IPS)',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 4,
    defaultDpl: 'Kewargaan, Penalaran Kritis, Kolaborasi',
    elemen: [
      {
        nama: 'Pemahaman Konsep',
        deskripsi:
          'Memahami keberagaman kondisi geografis Indonesia, konektivitas antarruang, perubahan sosial-budaya, interaksi masyarakat dengan lingkungan, dinamika penduduk, kegiatan ekonomi, pasar, perdagangan internasional, serta perkembangan sejarah nasional.',
      },
      {
        nama: 'Keterampilan Proses',
        deskripsi:
          'Mengamati fenomena sosial, menyusun pertanyaan penelitian sosial, mengumpulkan informasi dari berbagai sumber primer/sekunder, mengolah dan menganalisis data sosial, serta menyajikan proyek solusi masalah sosial.',
      },
    ],
  },
  'Pendidikan Pancasila': {
    mapel: 'Pendidikan Pancasila',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 3,
    defaultDpl: 'Kewargaan, Keimanan & Ketakwaan, Kolaborasi',
    elemen: [
      {
        nama: 'Pancasila',
        deskripsi:
          'Memahami sejarah kelahiran, perumusan, dan penetapan Pancasila; mempraktikkan nilai-nilai Pancasila sebagai dasar negara, pandangan hidup, dan ideologi negara dalam kehidupan bermasyarakat, berbangsa, dan bernegara.',
      },
      {
        nama: 'UUD NRI Tahun 1945',
        deskripsi:
          'Memahami sejarah perumusan dan pengesahan UUD NRI Tahun 1945, tata urutan peraturan perundang-undangan di Indonesia, serta mempraktikkan hak dan kewajiban warga negara sesuai norma hukum.',
      },
      {
        nama: 'Bhinneka Tunggal Ika',
        deskripsi:
          'Mengidentifikasi keberagaman suku, agama, ras, dan antargolongan dalam bingkai Bhinneka Tunggal Ika, menjaga toleransi, dan merawat tradisi serta kearifan lokal Nusantara.',
      },
      {
        nama: 'NKRI',
        deskripsi:
          'Memahami wilayah Negara Kesatuan Republik Indonesia sebagai satu kesatuan utuh, otonomi daerah, wawasan Nusantara, serta berpartisipasi aktif menjaga keutuhan dan kedaulatan NKRI.',
      },
    ],
  },
  Informatika: {
    mapel: 'Informatika',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 3,
    defaultDpl: 'Penalaran Kritis, Kreativitas, Kolaborasi',
    elemen: [
      {
        nama: 'Berpikir Komputasional',
        deskripsi:
          'Menerapkan berpikir komputasional (dekomposisi, pengenalan pola, abstraksi, algoritma) untuk menyelesaikan persoalan diskrit, himpunan, representasi data, dan struktur data dasar.',
      },
      {
        nama: 'Teknologi Informasi dan Komunikasi & Sistem Komputer',
        deskripsi:
          'Memanfaatkan perkakas pengolah kata, angka, presentasi, memahami arsitektur sistem komputer, penyimpanan memori, serta jaringan komputer dan internet yang aman.',
      },
      {
        nama: 'Analisis Data, Algoritma Pemrograman & Dampak Sosial Informatika',
        deskripsi:
          'Mengolah dan memvisualisasikan data terstruktur, mengembangkan program visual/tekstual modular sederhana, serta memahami etika digital, keamanan siber, dan jejak digital.',
      },
    ],
  },
  PJOK: {
    mapel: 'PJOK',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 3,
    defaultDpl: 'Kesehatan, Kolaborasi, Kemandirian',
    elemen: [
      {
        nama: 'Terampil Bergerak & Belajar Melalui Gerak',
        deskripsi:
          'Menganalisis dan mempraktikkan keterampilan gerak spesifik dalam permainan invasi, net, lapangan, bela diri, atletik, senam lantai, dan aktivitas gerak berirama dengan menjunjung sportivitas dan kerja sama.',
      },
      {
        nama: 'Bergaya Hidup Aktif & Memilih Hidup yang Menyehatkan',
        deskripsi:
          'Merancang dan mempraktikkan program latihan kebugaran jasmani terkait kesehatan dan keterampilan, pola makan bergizi seimbang, pencegahan pergaulan bebas, serta keselamatan di jalan raya.',
      },
    ],
  },
  'Seni Budaya': {
    mapel: 'Seni Budaya',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 3,
    defaultDpl: 'Kreativitas, Komunikasi, Kewargaan',
    elemen: [
      {
        nama: 'Mengalami & Merefleksikan',
        deskripsi:
          'Mengamati, mengenal, merekam, dan menuangkan pengalaman serta pengamatan terhadap unsur, prinsip, gaya, atau teknik seni rupa, musik, tari, atau teater Nusantara dan mancanegara.',
      },
      {
        nama: 'Berpikir dan Bekerja Artistik & Menciptakan',
        deskripsi:
          'Mengeksplorasi berbagai media, alat, bahan, dan teknik untuk menciptakan karya seni yang orisinal, ekspresif, serta berdampak positif bagi lingkungan sekolah dan masyarakat.',
      },
    ],
  },
  'Pendidikan Agama dan Budi Pekerti': {
    mapel: 'Pendidikan Agama dan Budi Pekerti',
    referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
    defaultJpPerMinggu: 3,
    defaultDpl: 'Keimanan & Ketakwaan, Kewargaan, Kolaborasi',
    elemen: [
      {
        nama: 'Al-Qur’an dan Hadis / Kitab Suci',
        deskripsi:
          'Membaca, memahami, dan meneladani pesan pokok ayat-ayat suci dan hadis tentang iman, ilmu pengetahuan, kepedulian sosial, toleransi, dan pelestarian alam.',
      },
      {
        nama: 'Akidah, Akhlak, Ibadah & Sejarah Peradaban',
        deskripsi:
          'Meyakini rukun iman, membiasakan akhlak mulia dalam pergaulan remaja, melaksanakan ketentuan ibadah wajib/sunnah dengan benar, serta meneladani sejarah peradaban dan tokoh inspiratif.',
      },
    ],
  },
  'Bahasa Daerah / Muatan Lokal': {
    mapel: 'Bahasa Daerah / Muatan Lokal',
    referensiRegulasi: 'Capaian Pembelajaran Muatan Lokal Fase D Kurikulum Merdeka',
    defaultJpPerMinggu: 2,
    defaultDpl: 'Kewargaan, Komunikasi, Kreativitas',
    elemen: [
      {
        nama: 'Menyimak & Membaca Teks Budaya Daerah',
        deskripsi:
          'Memahami ragam teks sastra dan nonsastra berbahasa daerah (tembang, geguritan, cerita rakyat, berita daerah, aksara tradisional) beserta nilai budi pekerti di dalamnya.',
      },
      {
        nama: 'Berbicara & Menulis Bahasa Daerah',
        deskripsi:
          'Menggunakan unggah-ungguh basa / tingkat tutur bahasa daerah yang santun dalam komunikasi lisan dan menulis karya sederhana beraksara Latin maupun aksara daerah.',
      },
    ],
  },
  "Baca Tulis Al-Qur'an (BTA)": {
    mapel: "Baca Tulis Al-Qur'an (BTA)",
    referensiRegulasi: 'Kurikulum Muatan Lokal BTA Fase D SMP',
    defaultJpPerMinggu: 2,
    defaultDpl: 'Keimanan & Ketakwaan, Kemandirian',
    elemen: [
      {
        nama: 'Tajwid dan Kelancaran Tilawah',
        deskripsi:
          'Membaca ayat-ayat Al-Qur’an dengan makharijul huruf dan hukum tajwid (nun sukun, mim sukun, mad, qalqalah, waqaf) secara tartil dan fasih.',
      },
      {
        nama: 'Khat / Menulis & Tahfidz Juz 30',
        deskripsi:
          'Menulis huruf hijaiyah sambung dan ayat Al-Qur’an sesuai kaidah imla/khat sederhana serta menghafal surah-surah pilihan Juz 30 beserta kandungan maknanya.',
      },
    ],
  },
};

export const GANJIL_MONTH_DEFAULTS: Array<{
  monthIndex: number;
  monthName: string;
  totalWeeks: number;
  nonEffectiveWeeks: number[];
  nonEffectiveReasons: Record<string, string>;
}> = [
  {
    monthIndex: 7,
    monthName: 'Juli',
    totalWeeks: 5,
    nonEffectiveWeeks: [1, 2],
    nonEffectiveReasons: {
      '1': 'Libur Kenaikan Kelas',
      '2': 'MPLS & Asesmen Diagnostik Awal',
    },
  },
  {
    monthIndex: 8,
    monthName: 'Agustus',
    totalWeeks: 4,
    nonEffectiveWeeks: [],
    nonEffectiveReasons: {},
  },
  {
    monthIndex: 9,
    monthName: 'September',
    totalWeeks: 4,
    nonEffectiveWeeks: [4],
    nonEffectiveReasons: {
      '4': 'Sumatif Tengah Semester (STS / ATS)',
    },
  },
  {
    monthIndex: 10,
    monthName: 'Oktober',
    totalWeeks: 5,
    nonEffectiveWeeks: [],
    nonEffectiveReasons: {},
  },
  {
    monthIndex: 11,
    monthName: 'November',
    totalWeeks: 4,
    nonEffectiveWeeks: [],
    nonEffectiveReasons: {},
  },
  {
    monthIndex: 12,
    monthName: 'Desember',
    totalWeeks: 4,
    nonEffectiveWeeks: [2, 3, 4],
    nonEffectiveReasons: {
      '2': 'Sumatif Akhir Semester (ASAS)',
      '3': 'Pengolahan Nilai & Classmeeting',
      '4': 'Pembagian Rapor & Libur Semester',
    },
  },
];

export const GENAP_MONTH_DEFAULTS: Array<{
  monthIndex: number;
  monthName: string;
  totalWeeks: number;
  nonEffectiveWeeks: number[];
  nonEffectiveReasons: Record<string, string>;
}> = [
  {
    monthIndex: 1,
    monthName: 'Januari',
    totalWeeks: 4,
    nonEffectiveWeeks: [],
    nonEffectiveReasons: {},
  },
  {
    monthIndex: 2,
    monthName: 'Februari',
    totalWeeks: 4,
    nonEffectiveWeeks: [],
    nonEffectiveReasons: {},
  },
  {
    monthIndex: 3,
    monthName: 'Maret',
    totalWeeks: 4,
    nonEffectiveWeeks: [3, 4],
    nonEffectiveReasons: {
      '3': 'Sumatif Tengah Semester (STS / ATS)',
      '4': 'Jeda Tengah Semester / Hari Besar',
    },
  },
  {
    monthIndex: 4,
    monthName: 'April',
    totalWeeks: 5,
    nonEffectiveWeeks: [1],
    nonEffectiveReasons: {
      '1': 'Kegiatan Penguatan Proyek / Libur Khusus',
    },
  },
  {
    monthIndex: 5,
    monthName: 'Mei',
    totalWeeks: 4,
    nonEffectiveWeeks: [],
    nonEffectiveReasons: {},
  },
  {
    monthIndex: 6,
    monthName: 'Juni',
    totalWeeks: 4,
    nonEffectiveWeeks: [2, 3, 4],
    nonEffectiveReasons: {
      '2': 'Sumatif Akhir Tahun (ASAT / ASAJ)',
      '3': 'Classmeeting & Pengolahan Rapor',
      '4': 'Pembagian Rapor & Libur Kenaikan Kelas',
    },
  },
];

export function getSubjectCpSpec(subjectNama: string): SubjectCpSpec {
  const mapel = matchMapelOptionFromSubjectName(subjectNama);
  return SUBJECT_CP_FASE_D[mapel];
}

export function buildCpSummaryText(subjectNama: string): string {
  const spec = getSubjectCpSpec(subjectNama);
  const lines = spec.elemen.map((el) => `[${el.nama}] ${el.deskripsi}`);
  return `${spec.referensiRegulasi}\n${lines.join('\n')}`;
}

export function createDefaultSemesterWeekConfig(
  semester: 'Ganjil' | 'Genap',
  jpPerMinggu?: number,
): SemesterWeekConfig {
  const cleanJp = Math.max(1, Math.min(16, Math.round(Number(jpPerMinggu) || 3)));
  const template = semester === 'Ganjil' ? GANJIL_MONTH_DEFAULTS : GENAP_MONTH_DEFAULTS;
  return {
    semester,
    jpPerMinggu: cleanJp,
    cadanganJp: cleanJp,
    months: template.map((m) => ({
      monthIndex: m.monthIndex,
      monthName: m.monthName,
      totalWeeks: m.totalWeeks,
      nonEffectiveWeeks: [...m.nonEffectiveWeeks],
      nonEffectiveReasons: { ...m.nonEffectiveReasons },
    })),
  };
}

export interface SemesterEffectiveStats {
  totalCalendarWeeks: number;
  totalNonEffectiveWeeks: number;
  totalEffectiveWeeks: number;
  totalEffectiveJp: number;
  cadanganJp: number;
  usableJp: number;
  months: Array<{
    monthIndex: number;
    monthName: string;
    totalWeeks: number;
    nonEffectiveCount: number;
    effectiveWeeks: number;
  }>;
}

export function computeSemesterWeekStats(config: SemesterWeekConfig): SemesterEffectiveStats {
  let totalCalendarWeeks = 0;
  let totalNonEffectiveWeeks = 0;

  const months = config.months.map((m) => {
    const totalWeeks = Math.max(1, Math.min(5, Math.round(Number(m.totalWeeks) || 4)));
    const validNonEff = Array.from(
      new Set(
        (m.nonEffectiveWeeks ?? []).filter(
          (w) => Number.isInteger(w) && w >= 1 && w <= totalWeeks,
        ),
      ),
    );
    const nonEffectiveCount = validNonEff.length;
    const effectiveWeeks = Math.max(0, totalWeeks - nonEffectiveCount);
    totalCalendarWeeks += totalWeeks;
    totalNonEffectiveWeeks += nonEffectiveCount;
    return {
      monthIndex: m.monthIndex,
      monthName: m.monthName,
      totalWeeks,
      nonEffectiveCount,
      effectiveWeeks,
    };
  });

  const totalEffectiveWeeks = Math.max(0, totalCalendarWeeks - totalNonEffectiveWeeks);
  const jpPerMinggu = Math.max(1, Math.min(16, Math.round(Number(config.jpPerMinggu) || 3)));
  const cadanganJp = Math.max(0, Math.min(60, Math.round(Number(config.cadanganJp) || 0)));
  const totalEffectiveJp = totalEffectiveWeeks * jpPerMinggu;
  const usableJp = Math.max(0, totalEffectiveJp - cadanganJp);

  return {
    totalCalendarWeeks,
    totalNonEffectiveWeeks,
    totalEffectiveWeeks,
    totalEffectiveJp,
    cadanganJp,
    usableJp,
    months,
  };
}

export interface WeekSlotDescriptor {
  key: string; // e.g. "m7_w1"
  monthIndex: number;
  monthName: string;
  weekNum: number;
  isEffective: boolean;
  reason: string;
}

export function getSemesterWeekColumns(config: SemesterWeekConfig): WeekSlotDescriptor[] {
  const cols: WeekSlotDescriptor[] = [];
  for (const m of config.months) {
    const totalW = Math.max(1, Math.min(5, Math.round(Number(m.totalWeeks) || 4)));
    const nonEffSet = new Set(m.nonEffectiveWeeks ?? []);
    for (let w = 1; w <= totalW; w++) {
      const isEff = !nonEffSet.has(w);
      cols.push({
        key: `m${m.monthIndex}_w${w}`,
        monthIndex: m.monthIndex,
        monthName: m.monthName,
        weekNum: w,
        isEffective: isEff,
        reason: isEff ? '' : String(m.nonEffectiveReasons?.[String(w)] ?? 'Tidak Efektif'),
      });
    }
  }
  return cols;
}

function makeShortChapterLabel(rawChapter: string): string {
  const cleaned = rawChapter.replace(/^Bab\s+\d+\s*:\s*/i, '').replace(/^Chapter\s+\d+\s*:\s*/i, '');
  return cleaned.trim().slice(0, 180) || rawChapter.trim().slice(0, 180);
}

function distributeTotalJpAcrossCount(totalJp: number, count: number): number[] {
  if (count <= 0) return [];
  const safeTotal = Math.max(count, totalJp);
  const base = Math.floor(safeTotal / count);
  const rem = safeTotal % count;
  return Array.from({ length: count }, (_, idx) => base + (idx < rem ? 1 : 0));
}

export function autoDistributePromesWeeks(
  items: ProtaAtpItem[],
  config: SemesterWeekConfig,
  semester: 'Ganjil' | 'Genap',
): ProtaAtpItem[] {
  const cols = getSemesterWeekColumns(config);
  const effectiveCols = cols.filter((c) => c.isEffective);
  const jpPerWeek = Math.max(1, Math.min(16, Math.round(Number(config.jpPerMinggu) || 3)));

  // Track remaining JP capacity per effective week
  const weekRemaining = new Map<string, number>();
  for (const col of effectiveCols) {
    weekRemaining.set(col.key, jpPerWeek);
  }

  let cursor = 0;

  return items.map((item) => {
    if (item.semester !== semester) return item;
    let remainingToAssign = Math.max(0, Math.round(Number(item.alokasiJp) || 0));
    const nextAlloc: Record<string, number> = {};

    while (remainingToAssign > 0 && cursor < effectiveCols.length) {
      const col = effectiveCols[cursor];
      const cap = weekRemaining.get(col.key) ?? 0;
      if (cap <= 0) {
        cursor += 1;
        continue;
      }
      const take = Math.min(remainingToAssign, cap);
      nextAlloc[col.key] = (nextAlloc[col.key] ?? 0) + take;
      weekRemaining.set(col.key, cap - take);
      remainingToAssign -= take;
      if (cap - take <= 0) {
        cursor += 1;
      }
    }

    return {
      ...item,
      weekAllocations: nextAlloc,
    };
  });
}

export function buildDefaultAtpFromKurikulum(params: {
  subjectNama: string;
  tingkat: '7' | '8' | '9';
  ganjilConfig: SemesterWeekConfig;
  genapConfig: SemesterWeekConfig;
}): ProtaAtpItem[] {
  const { subjectNama, tingkat, ganjilConfig, genapConfig } = params;
  const spec = getSubjectCpSpec(subjectNama);
  const mapelData = KURIKULUM_DATA[spec.mapel] ?? {};
  const ganjilStats = computeSemesterWeekStats(ganjilConfig);
  const genapStats = computeSemesterWeekStats(genapConfig);

  const buildSemesterItems = (
    semester: 'Ganjil' | 'Genap',
    usableJp: number,
  ): ProtaAtpItem[] => {
    const key = `${tingkat}_${semester}`;
    const chaptersObj = mapelData[key] ?? {};
    const entries = Object.entries(chaptersObj);

    const rawRows: Array<{
      materiPokok: string;
      tp: string;
      elemenCp: string;
    }> = [];

    for (const [chapterTitle, tps] of entries) {
      const shortMateri = makeShortChapterLabel(chapterTitle);
      for (const tpText of tps) {
        const elIndex = rawRows.length % spec.elemen.length;
        rawRows.push({
          materiPokok: shortMateri,
          tp: tpText,
          elemenCp: spec.elemen[elIndex]?.nama ?? 'Pemahaman Konsep',
        });
      }
    }

    if (rawRows.length === 0) {
      // Fallback generic 4 TP rows for custom local subjects
      for (let i = 1; i <= 4; i++) {
        rawRows.push({
          materiPokok: `Unit Pembelajaran ${i} (${subjectNama})`,
          tp: `Peserta didik mampu memahami, menerapkan, dan merefleksikan materi inti ${subjectNama} bagian ${i} pada Kelas ${tingkat} Semester ${semester}.`,
          elemenCp: spec.elemen[(i - 1) % spec.elemen.length]?.nama ?? 'Pemahaman Konsep',
        });
      }
    }

    const jpList = distributeTotalJpAcrossCount(usableJp, rawRows.length);
    const semCode = semester === 'Ganjil' ? '1' : '2';

    return rawRows.map((row, idx) => ({
      id: `tp_${tingkat}_${semCode}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      semester,
      kodeTp: `TP.${tingkat}.${semCode}.${idx + 1}`,
      elemenCp: row.elemenCp,
      tujuanPembelajaran: row.tp,
      materiPokok: row.materiPokok,
      alokasiJp: jpList[idx] ?? 2,
      profilLulusan: spec.defaultDpl,
      weekAllocations: {},
    }));
  };

  const ganjilItems = buildSemesterItems('Ganjil', ganjilStats.usableJp);
  const genapItems = buildSemesterItems('Genap', genapStats.usableJp);

  let combined = [...ganjilItems, ...genapItems];
  combined = autoDistributePromesWeeks(combined, ganjilConfig, 'Ganjil');
  combined = autoDistributePromesWeeks(combined, genapConfig, 'Genap');
  return combined;
}

export function getItemScheduledJp(
  item: ProtaAtpItem,
  config: SemesterWeekConfig,
): number {
  const effectiveKeys = new Set(
    getSemesterWeekColumns(config)
      .filter((c) => c.isEffective)
      .map((c) => c.key),
  );
  let sum = 0;
  for (const [key, val] of Object.entries(item.weekAllocations ?? {})) {
    if (effectiveKeys.has(key)) {
      sum += Math.max(0, Math.round(Number(val) || 0));
    }
  }
  return sum;
}

export function inferSubjectDefaultJp(
  subject: Subject | undefined,
  timetableLoads?: Array<{ subjectId: string; jpPerMinggu: number }>,
): number {
  if (subject && timetableLoads && timetableLoads.length > 0) {
    const matches = timetableLoads.filter((l) => l.subjectId === subject.id && l.jpPerMinggu > 0);
    if (matches.length > 0) {
      const avg = Math.round(
        matches.reduce((acc, m) => acc + m.jpPerMinggu, 0) / matches.length,
      );
      if (avg >= 1 && avg <= 16) return avg;
    }
  }
  if (subject) {
    return getSubjectCpSpec(subject.nama).defaultJpPerMinggu;
  }
  return 4;
}

export function sanitizeSemesterWeekConfig(
  raw: unknown,
  semester: 'Ganjil' | 'Genap',
): SemesterWeekConfig {
  const fallback = createDefaultSemesterWeekConfig(semester, 4);
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const jpPerMinggu = Math.max(
    1,
    Math.min(16, Math.round(Number(obj.jpPerMinggu) || fallback.jpPerMinggu)),
  );
  const cadanganJp = Math.max(
    0,
    Math.min(60, Math.round(Number(obj.cadanganJp ?? fallback.cadanganJp) || 0)),
  );

  const rawMonths = Array.isArray(obj.months) ? obj.months : [];
  const months: EffectiveWeekMonth[] = fallback.months.map((defMonth, idx) => {
    const candidate = (rawMonths[idx] ??
      rawMonths.find(
        (m) => m && typeof m === 'object' && Number((m as Record<string, unknown>).monthIndex) === defMonth.monthIndex,
      )) as Record<string, unknown> | undefined;

    if (!candidate) return defMonth;
    const totalWeeks = Math.max(
      1,
      Math.min(5, Math.round(Number(candidate.totalWeeks) || defMonth.totalWeeks)),
    );
    const nonEffectiveWeeks = Array.isArray(candidate.nonEffectiveWeeks)
      ? Array.from(
          new Set(
            candidate.nonEffectiveWeeks
              .map((w) => Math.round(Number(w)))
              .filter((w) => Number.isInteger(w) && w >= 1 && w <= totalWeeks),
          ),
        ).sort((a, b) => a - b)
      : [...defMonth.nonEffectiveWeeks];

    const nonEffectiveReasons: Record<string, string> = {};
    if (candidate.nonEffectiveReasons && typeof candidate.nonEffectiveReasons === 'object') {
      for (const [k, v] of Object.entries(candidate.nonEffectiveReasons as Record<string, unknown>)) {
        const wNum = Number(k);
        if (Number.isInteger(wNum) && wNum >= 1 && wNum <= totalWeeks) {
          const cleanReason = String(v ?? '').trim().slice(0, 120);
          if (cleanReason) nonEffectiveReasons[String(wNum)] = cleanReason;
        }
      }
    }

    return {
      monthIndex: defMonth.monthIndex,
      monthName: defMonth.monthName,
      totalWeeks,
      nonEffectiveWeeks,
      nonEffectiveReasons,
    };
  });

  return {
    semester,
    jpPerMinggu,
    cadanganJp,
    months,
  };
}

export function sanitizeProtaAtpItems(raw: unknown): ProtaAtpItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ProtaAtpItem[] = [];

  for (let i = 0; i < Math.min(80, raw.length); i++) {
    const row = raw[i];
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const semester: 'Ganjil' | 'Genap' = r.semester === 'Genap' ? 'Genap' : 'Ganjil';
    const rawWeekAlloc =
      r.weekAllocations && typeof r.weekAllocations === 'object'
        ? (r.weekAllocations as Record<string, unknown>)
        : {};
    const weekAllocations: Record<string, number> = {};
    for (const [wk, jpVal] of Object.entries(rawWeekAlloc)) {
      if (/^m\d{1,2}_w[1-5]$/.test(wk)) {
        const num = Math.max(0, Math.min(16, Math.round(Number(jpVal) || 0)));
        if (num > 0) weekAllocations[wk] = num;
      }
    }

    items.push({
      id:
        String(r.id ?? `tp_${i + 1}`)
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 64) || `tp_${i + 1}`,
      semester,
      kodeTp: String(r.kodeTp ?? `TP.${i + 1}`).trim().slice(0, 40) || `TP.${i + 1}`,
      elemenCp: String(r.elemenCp ?? '').trim().slice(0, 120),
      tujuanPembelajaran: String(r.tujuanPembelajaran ?? '').trim().slice(0, 1000),
      materiPokok: String(r.materiPokok ?? '').trim().slice(0, 240),
      alokasiJp: Math.max(1, Math.min(60, Math.round(Number(r.alokasiJp) || 2))),
      profilLulusan: String(r.profilLulusan ?? '').trim().slice(0, 180),
      weekAllocations,
    });
  }

  return items;
}

export function createNewProtaPromesDraft(params: {
  subject: Subject;
  tingkat: '7' | '8' | '9';
  tahunAjaran: string;
  guruUid: string;
  guruNama: string;
  guruNip: string;
  jpPerMinggu?: number;
}): Omit<ProtaPromesPlan, 'id' | 'createdAt' | 'updatedAt'> {
  const jp = params.jpPerMinggu ?? inferSubjectDefaultJp(params.subject);
  const ganjilConfig = createDefaultSemesterWeekConfig('Ganjil', jp);
  const genapConfig = createDefaultSemesterWeekConfig('Genap', jp);
  const items = buildDefaultAtpFromKurikulum({
    subjectNama: params.subject.nama,
    tingkat: params.tingkat,
    ganjilConfig,
    genapConfig,
  });

  return {
    subjectId: params.subject.id,
    subjectNama: params.subject.nama,
    tingkat: params.tingkat,
    fase: 'Fase D',
    tahunAjaran: params.tahunAjaran,
    cpSummary: buildCpSummaryText(params.subject.nama),
    ganjilConfig,
    genapConfig,
    items,
    guruUid: params.guruUid,
    guruNama: params.guruNama,
    guruNip: params.guruNip,
  };
}
