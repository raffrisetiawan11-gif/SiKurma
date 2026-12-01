import express from 'express';
import fs from 'fs';
import path from 'path';
import type {
  AssessmentColumn,
  Classroom,
  DatabaseState,
  GradeRecord,
  KatrolLog,
  KatrolMethod,
  KatrolParams,
  SchoolConfig,
  Student,
  Subject,
} from './src/types/curriculum.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'kurikulum-db.json');

function createInitialState(): DatabaseState {
  const now = new Date().toISOString();

  const config: SchoolConfig = {
    namaSekolah: 'SMP Negeri 1 Nusantara',
    npsn: '20532148',
    tahunAjaran: '2026/2027',
    semester: 'Ganjil',
    faseDefault: 'Fase D',
    kepalaSekolah: 'Drs. Hendra Wijaya, M.Pd.',
    wakaKurikulum: 'Raffri Setiawan, S.Pd., M.Pd.',
  };

  const classes: Classroom[] = [
    {
      id: 'cls-7a',
      nama: 'VII-A',
      tingkat: 'VII',
      fase: 'Fase D',
      waliKelas: 'Siti Aminah, S.Pd.',
    },
    {
      id: 'cls-7b',
      nama: 'VII-B',
      tingkat: 'VII',
      fase: 'Fase D',
      waliKelas: 'Budi Santoso, S.Pd.',
    },
    {
      id: 'cls-8a',
      nama: 'VIII-A',
      tingkat: 'VIII',
      fase: 'Fase D',
      waliKelas: 'Dewi Lestari, M.Pd.',
    },
  ];

  const students: Student[] = [
    // VII-A (12 students)
    { id: 'stu-7a-01', nis: '26001', nisn: '0134501201', nama: 'Aditya Pratama Putra', jenisKelamin: 'L', classId: 'cls-7a' },
    { id: 'stu-7a-02', nis: '26002', nisn: '0134501202', nama: 'Aisyah Nurul Hidayah', jenisKelamin: 'P', classId: 'cls-7a' },
    { id: 'stu-7a-03', nis: '26003', nisn: '0134501203', nama: 'Bagas Kurniawan', jenisKelamin: 'L', classId: 'cls-7a' },
    { id: 'stu-7a-04', nis: '26004', nisn: '0134501204', nama: 'Citra Ayu Permatasari', jenisKelamin: 'P', classId: 'cls-7a' },
    { id: 'stu-7a-05', nis: '26005', nisn: '0134501205', nama: 'Dimas Arya Saputra', jenisKelamin: 'L', classId: 'cls-7a' },
    { id: 'stu-7a-06', nis: '26006', nisn: '0134501206', nama: 'Eka Putri Ramadhani', jenisKelamin: 'P', classId: 'cls-7a' },
    { id: 'stu-7a-07', nis: '26007', nisn: '0134501207', nama: 'Fajar Nugroho', jenisKelamin: 'L', classId: 'cls-7a' },
    { id: 'stu-7a-08', nis: '26008', nisn: '0134501208', nama: 'Gita Maharani', jenisKelamin: 'P', classId: 'cls-7a' },
    { id: 'stu-7a-09', nis: '26009', nisn: '0134501209', nama: 'Hafiz Al-Faruq', jenisKelamin: 'L', classId: 'cls-7a' },
    { id: 'stu-7a-10', nis: '26010', nisn: '0134501210', nama: 'Intan Kusuma Wardani', jenisKelamin: 'P', classId: 'cls-7a' },
    { id: 'stu-7a-11', nis: '26011', nisn: '0134501211', nama: 'Kevin Mahendra', jenisKelamin: 'L', classId: 'cls-7a' },
    { id: 'stu-7a-12', nis: '26012', nisn: '0134501212', nama: 'Laila Sari Dewi', jenisKelamin: 'P', classId: 'cls-7a' },
    // VII-B (8 students)
    { id: 'stu-7b-01', nis: '26013', nisn: '0134501301', nama: 'Muhammad Rizky', jenisKelamin: 'L', classId: 'cls-7b' },
    { id: 'stu-7b-02', nis: '26014', nisn: '0134501302', nama: 'Nadia Safitri', jenisKelamin: 'P', classId: 'cls-7b' },
    { id: 'stu-7b-03', nis: '26015', nisn: '0134501303', nama: 'Oktavian Putra', jenisKelamin: 'L', classId: 'cls-7b' },
    { id: 'stu-7b-04', nis: '26016', nisn: '0134501304', nama: 'Putri Wulandari', jenisKelamin: 'P', classId: 'cls-7b' },
    { id: 'stu-7b-05', nis: '26017', nisn: '0134501305', nama: 'Rafi Akbar', jenisKelamin: 'L', classId: 'cls-7b' },
    { id: 'stu-7b-06', nis: '26018', nisn: '0134501306', nama: 'Salsa Bila Azzahra', jenisKelamin: 'P', classId: 'cls-7b' },
    { id: 'stu-7b-07', nis: '26019', nisn: '0134501307', nama: 'Teguh Prasetyo', jenisKelamin: 'L', classId: 'cls-7b' },
    { id: 'stu-7b-08', nis: '26020', nisn: '0134501308', nama: 'Zahra Khairunnisa', jenisKelamin: 'P', classId: 'cls-7b' },
    // VIII-A (8 students)
    { id: 'stu-8a-01', nis: '25001', nisn: '0124501101', nama: 'Ahmad Fauzan', jenisKelamin: 'L', classId: 'cls-8a' },
    { id: 'stu-8a-02', nis: '25002', nisn: '0124501102', nama: 'Bunga Melati', jenisKelamin: 'P', classId: 'cls-8a' },
    { id: 'stu-8a-03', nis: '25003', nisn: '0124501103', nama: 'Candra Wijaya', jenisKelamin: 'L', classId: 'cls-8a' },
    { id: 'stu-8a-04', nis: '25004', nisn: '0124501104', nama: 'Dina Amelia', jenisKelamin: 'P', classId: 'cls-8a' },
    { id: 'stu-8a-05', nis: '25005', nisn: '0124501105', nama: 'Erlangga Pratama', jenisKelamin: 'L', classId: 'cls-8a' },
    { id: 'stu-8a-06', nis: '25006', nisn: '0124501106', nama: 'Farah Diba', jenisKelamin: 'P', classId: 'cls-8a' },
    { id: 'stu-8a-07', nis: '25007', nisn: '0124501107', nama: 'Gilang Ramadhan', jenisKelamin: 'L', classId: 'cls-8a' },
    { id: 'stu-8a-08', nis: '25008', nisn: '0124501108', nama: 'Hana Pertiwi', jenisKelamin: 'P', classId: 'cls-8a' },
  ];

  const subjects: Subject[] = [
    {
      id: 'sub-mat',
      kode: 'MAT',
      nama: 'Matematika',
      guruPengampu: 'Raffri Setiawan, S.Pd.',
      nipGuru: '198904122019031004',
      kktp: 75,
      bobotFormatif: 30,
      bobotSumatifLM: 40,
      bobotSumatifAkhir: 30,
      submittedClassIds: ['cls-7a'],
    },
    {
      id: 'sub-bind',
      kode: 'IND',
      nama: 'Bahasa Indonesia',
      guruPengampu: 'Siti Aminah, S.Pd.',
      nipGuru: '198607152014022003',
      kktp: 75,
      bobotFormatif: 30,
      bobotSumatifLM: 40,
      bobotSumatifAkhir: 30,
      submittedClassIds: ['cls-7a', 'cls-7b'],
    },
    {
      id: 'sub-ipa',
      kode: 'IPA',
      nama: 'Ilmu Pengetahuan Alam',
      guruPengampu: 'Dr. Wahyu Pratama, M.Si.',
      nipGuru: '198411032010011011',
      kktp: 75,
      bobotFormatif: 30,
      bobotSumatifLM: 40,
      bobotSumatifAkhir: 30,
      submittedClassIds: ['cls-7a'],
    },
    {
      id: 'sub-bing',
      kode: 'ING',
      nama: 'Bahasa Inggris',
      guruPengampu: 'Ratna Sari Dewi, S.Pd.',
      nipGuru: '199102202020122008',
      kktp: 75,
      bobotFormatif: 30,
      bobotSumatifLM: 40,
      bobotSumatifAkhir: 30,
      submittedClassIds: [],
    },
    {
      id: 'sub-pp',
      kode: 'PPKn',
      nama: 'Pendidikan Pancasila',
      guruPengampu: 'Budi Santoso, S.Pd.',
      nipGuru: '198208172009021005',
      kktp: 75,
      bobotFormatif: 30,
      bobotSumatifLM: 40,
      bobotSumatifAkhir: 30,
      submittedClassIds: ['cls-7a'],
    },
  ];

  const assessments: AssessmentColumn[] = [
    // VII-A Matematika
    { id: 'as-mat-7a-f1', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Bilangan Bulat', deskripsiTp: 'operasi hitung bilangan bulat', tanggal: '2026-08-14' },
    { id: 'as-mat-7a-f2', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 2: Aljabar Dasar', deskripsiTp: 'penyederhanaan bentuk aljabar', tanggal: '2026-09-10' },
    { id: 'as-mat-7a-s1', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Bilangan', deskripsiTp: 'pemecahan masalah bilangan rasional', tanggal: '2026-09-24' },
    { id: 'as-mat-7a-s2', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 2: Aljabar', deskripsiTp: 'persamaan linear satu variabel', tanggal: '2026-10-28' },
    { id: 'as-mat-7a-sas', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-25' },

    // VII-A Bahasa Indonesia
    { id: 'as-ind-7a-f1', subjectId: 'sub-bind', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Teks Deskripsi', deskripsiTp: 'identifikasi struktur teks deskripsi', tanggal: '2026-08-18' },
    { id: 'as-ind-7a-f2', subjectId: 'sub-bind', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 2: Puisi Rakyat', deskripsiTp: 'menulis pantun dan gurindam', tanggal: '2026-09-15' },
    { id: 'as-ind-7a-s1', subjectId: 'sub-bind', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Teks Deskripsi', deskripsiTp: 'menyajikan teks deskripsi lisan dan tulis', tanggal: '2026-09-28' },
    { id: 'as-ind-7a-sas', subjectId: 'sub-bind', classId: 'cls-7a', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-26' },

    // VII-A IPA
    { id: 'as-ipa-7a-f1', subjectId: 'sub-ipa', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Pengukuran', deskripsiTp: 'pengukuran besaran pokok dan turunan', tanggal: '2026-08-20' },
    { id: 'as-ipa-7a-s1', subjectId: 'sub-ipa', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Zat & Perubahannya', deskripsiTp: 'analisis perubahan fisika dan kimia', tanggal: '2026-10-05' },
    { id: 'as-ipa-7a-sas', subjectId: 'sub-ipa', classId: 'cls-7a', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-27' },

    // VII-A Bahasa Inggris (partially filled / draft for testing guru input)
    { id: 'as-ing-7a-f1', subjectId: 'sub-bing', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Self Introduction', deskripsiTp: 'memperkenalkan diri secara lisan', tanggal: '2026-08-22' },
    { id: 'as-ing-7a-s1', subjectId: 'sub-bing', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Daily Routines', deskripsiTp: 'menyusun teks deskriptif rutinitas harian', tanggal: '2026-10-12' },

    // VII-A Pendidikan Pancasila
    { id: 'as-pp-7a-f1', subjectId: 'sub-pp', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Sejarah Pancasila', deskripsiTp: 'kronologi perumusan Pancasila', tanggal: '2026-08-25' },
    { id: 'as-pp-7a-s1', subjectId: 'sub-pp', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Norma & UUD 1945', deskripsiTp: 'penerapan norma dalam kehidupan bermasyarakat', tanggal: '2026-10-15' },
    { id: 'as-pp-7a-sas', subjectId: 'sub-pp', classId: 'cls-7a', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-28' },

    // VII-B Bahasa Indonesia
    { id: 'as-ind-7b-f1', subjectId: 'sub-bind', classId: 'cls-7b', jenis: 'formatif', nama: 'TP 1: Teks Deskripsi', deskripsiTp: 'identifikasi struktur teks deskripsi', tanggal: '2026-08-19' },
    { id: 'as-ind-7b-s1', subjectId: 'sub-bind', classId: 'cls-7b', jenis: 'sumatif_lm', nama: 'LM 1: Teks Deskripsi', deskripsiTp: 'menyajikan teks deskripsi', tanggal: '2026-09-29' },
    { id: 'as-ind-7b-sas', subjectId: 'sub-bind', classId: 'cls-7b', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-26' },
  ];

  const mat7aScores: [number, number, number, number, number][] = [
    [86, 84, 82, 80, 78],
    [92, 90, 88, 91, 89],
    [68, 65, 62, 64, 60], // below KKTP -> great candidate for Katrol
    [80, 78, 76, 79, 75],
    [72, 70, 68, 71, 66], // below KKTP
    [88, 86, 85, 84, 82],
    [64, 62, 58, 60, 56], // below KKTP
    [90, 92, 89, 88, 86],
    [76, 74, 72, 75, 70], // borderline
    [84, 82, 80, 83, 81],
    [70, 68, 66, 67, 64], // below KKTP
    [82, 85, 81, 84, 80],
  ];

  const ind7aScores: [number, number, number, number][] = [
    [85, 88, 84, 86],
    [92, 94, 91, 90],
    [78, 80, 76, 75],
    [84, 82, 83, 80],
    [79, 77, 75, 76],
    [88, 90, 87, 86],
    [74, 76, 73, 72],
    [91, 90, 92, 89],
    [80, 82, 79, 78],
    [86, 85, 84, 83],
    [77, 78, 75, 74],
    [87, 89, 86, 85],
  ];

  const ipa7aScores: [number, number, number][] = [
    [82, 80, 79],
    [91, 90, 88],
    [72, 70, 68],
    [81, 79, 78],
    [75, 74, 72],
    [86, 85, 84],
    [70, 68, 69],
    [89, 88, 90],
    [78, 76, 75],
    [84, 82, 80],
    [73, 71, 70],
    [85, 84, 83],
  ];

  const pp7aScores: [number, number, number][] = [
    [86, 84, 85],
    [92, 91, 90],
    [78, 76, 75],
    [84, 83, 82],
    [80, 78, 77],
    [88, 87, 86],
    [76, 75, 74],
    [90, 91, 89],
    [81, 80, 79],
    [85, 84, 83],
    [78, 77, 76],
    [86, 85, 84],
  ];

  const ing7aScores: [number | null, number | null][] = [
    [84, 82],
    [90, 92],
    [74, null],
    [82, 80],
    [76, null],
    [86, 85],
    [null, null],
    [90, 88],
    [78, 76],
    [84, null],
    [null, null],
    [85, 83],
  ];

  const grades: GradeRecord[] = [];
  const stu7a = students.filter((s) => s.classId === 'cls-7a');

  stu7a.forEach((stu, i) => {
    const m = mat7aScores[i];
    grades.push({
      id: `cls-7a__sub-mat__${stu.id}`,
      classId: 'cls-7a',
      subjectId: 'sub-mat',
      studentId: stu.id,
      scores: {
        'as-mat-7a-f1': m[0],
        'as-mat-7a-f2': m[1],
        'as-mat-7a-s1': m[2],
        'as-mat-7a-s2': m[3],
        'as-mat-7a-sas': m[4],
      },
      katrolScore: null,
      catatanGuru: '',
      updatedAt: now,
    });

    const ind = ind7aScores[i];
    grades.push({
      id: `cls-7a__sub-bind__${stu.id}`,
      classId: 'cls-7a',
      subjectId: 'sub-bind',
      studentId: stu.id,
      scores: {
        'as-ind-7a-f1': ind[0],
        'as-ind-7a-f2': ind[1],
        'as-ind-7a-s1': ind[2],
        'as-ind-7a-sas': ind[3],
      },
      katrolScore: null,
      catatanGuru: '',
      updatedAt: now,
    });

    const ipa = ipa7aScores[i];
    grades.push({
      id: `cls-7a__sub-ipa__${stu.id}`,
      classId: 'cls-7a',
      subjectId: 'sub-ipa',
      studentId: stu.id,
      scores: {
        'as-ipa-7a-f1': ipa[0],
        'as-ipa-7a-s1': ipa[1],
        'as-ipa-7a-sas': ipa[2],
      },
      katrolScore: null,
      catatanGuru: '',
      updatedAt: now,
    });

    const pp = pp7aScores[i];
    grades.push({
      id: `cls-7a__sub-pp__${stu.id}`,
      classId: 'cls-7a',
      subjectId: 'sub-pp',
      studentId: stu.id,
      scores: {
        'as-pp-7a-f1': pp[0],
        'as-pp-7a-s1': pp[1],
        'as-pp-7a-sas': pp[2],
      },
      katrolScore: null,
      catatanGuru: '',
      updatedAt: now,
    });

    const ing = ing7aScores[i];
    grades.push({
      id: `cls-7a__sub-bing__${stu.id}`,
      classId: 'cls-7a',
      subjectId: 'sub-bing',
      studentId: stu.id,
      scores: {
        'as-ing-7a-f1': ing[0],
        'as-ing-7a-s1': ing[1],
      },
      katrolScore: null,
      catatanGuru: '',
      updatedAt: now,
    });
  });

  // VII-B Bahasa Indonesia grades
  const stu7b = students.filter((s) => s.classId === 'cls-7b');
  const ind7bScores: [number, number, number][] = [
    [84, 82, 80],
    [88, 86, 85],
    [76, 75, 74],
    [90, 89, 88],
    [79, 77, 78],
    [87, 85, 86],
    [74, 72, 73],
    [91, 90, 89],
  ];
  stu7b.forEach((stu, i) => {
    const sc = ind7bScores[i];
    grades.push({
      id: `cls-7b__sub-bind__${stu.id}`,
      classId: 'cls-7b',
      subjectId: 'sub-bind',
      studentId: stu.id,
      scores: {
        'as-ind-7b-f1': sc[0],
        'as-ind-7b-s1': sc[1],
        'as-ind-7b-sas': sc[2],
      },
      katrolScore: null,
      catatanGuru: '',
      updatedAt: now,
    });
  });

  return {
    config,
    classes,
    students,
    subjects,
    assessments,
    grades,
    katrolLogs: [],
  };
}

function loadDatabase(): DatabaseState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      const initial = createInitialState();
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw) as DatabaseState;
  } catch (err) {
    console.error('Failed to load DB, initializing fresh state:', err);
    const initial = createInitialState();
    saveDatabase(initial);
    return initial;
  }
}

function saveDatabase(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

let db: DatabaseState = loadDatabase();

const app = express();
app.use(express.json({ limit: '5mb' }));

app.get('/api/state', (_req, res) => {
  res.json(db);
});

app.put('/api/config', (req, res) => {
  const payload = req.body as Partial<SchoolConfig>;
  db.config = {
    ...db.config,
    namaSekolah: String(payload.namaSekolah ?? db.config.namaSekolah).trim().slice(0, 120),
    npsn: String(payload.npsn ?? db.config.npsn).trim().slice(0, 30),
    tahunAjaran: String(payload.tahunAjaran ?? db.config.tahunAjaran).trim().slice(0, 30),
    semester: payload.semester === 'Genap' ? 'Genap' : 'Ganjil',
    faseDefault: String(payload.faseDefault ?? db.config.faseDefault).trim().slice(0, 30),
    kepalaSekolah: String(payload.kepalaSekolah ?? db.config.kepalaSekolah).trim().slice(0, 120),
    wakaKurikulum: String(payload.wakaKurikulum ?? db.config.wakaKurikulum).trim().slice(0, 120),
  };
  saveDatabase(db);
  res.json(db.config);
});

// Classes CRUD
app.post('/api/classes', (req, res) => {
  const { nama, tingkat, fase, waliKelas } = req.body as Partial<Classroom>;
  if (!nama || !nama.trim()) {
    res.status(400).json({ error: 'Nama kelas wajib diisi.' });
    return;
  }
  const item: Classroom = {
    id: makeId('cls'),
    nama: nama.trim().slice(0, 40),
    tingkat: String(tingkat ?? 'VII').trim().slice(0, 20),
    fase: String(fase ?? db.config.faseDefault).trim().slice(0, 30),
    waliKelas: String(waliKelas ?? '-').trim().slice(0, 100),
  };
  db.classes.push(item);
  saveDatabase(db);
  res.status(201).json(item);
});

app.put('/api/classes/:id', (req, res) => {
  const { id } = req.params;
  const idx = db.classes.findIndex((c) => c.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Kelas tidak ditemukan.' });
    return;
  }
  const { nama, tingkat, fase, waliKelas } = req.body as Partial<Classroom>;
  db.classes[idx] = {
    ...db.classes[idx],
    nama: nama !== undefined ? nama.trim().slice(0, 40) : db.classes[idx].nama,
    tingkat: tingkat !== undefined ? tingkat.trim().slice(0, 20) : db.classes[idx].tingkat,
    fase: fase !== undefined ? fase.trim().slice(0, 30) : db.classes[idx].fase,
    waliKelas: waliKelas !== undefined ? waliKelas.trim().slice(0, 100) : db.classes[idx].waliKelas,
  };
  saveDatabase(db);
  res.json(db.classes[idx]);
});

app.delete('/api/classes/:id', (req, res) => {
  const { id } = req.params;
  db.classes = db.classes.filter((c) => c.id !== id);
  db.students = db.students.filter((s) => s.classId !== id);
  db.assessments = db.assessments.filter((a) => a.classId !== id);
  db.grades = db.grades.filter((g) => g.classId !== id);
  db.subjects = db.subjects.map((sub) => ({
    ...sub,
    submittedClassIds: sub.submittedClassIds.filter((cid) => cid !== id),
  }));
  saveDatabase(db);
  res.json({ ok: true });
});

// Students CRUD + Bulk Import
app.post('/api/students', (req, res) => {
  const { nis, nisn, nama, jenisKelamin, classId } = req.body as Partial<Student>;
  if (!nama || !nama.trim() || !classId) {
    res.status(400).json({ error: 'Nama siswa dan kelas wajib diisi.' });
    return;
  }
  const item: Student = {
    id: makeId('stu'),
    nis: String(nis ?? '').trim().slice(0, 30),
    nisn: String(nisn ?? '').trim().slice(0, 30),
    nama: nama.trim().slice(0, 120),
    jenisKelamin: jenisKelamin === 'P' ? 'P' : 'L',
    classId,
  };
  db.students.push(item);
  saveDatabase(db);
  res.status(201).json(item);
});

app.post('/api/students/bulk', (req, res) => {
  const {
    classId,
    autoCreateClasses = true,
    skipDuplicates = true,
    rows,
  } = req.body as {
    classId?: string;
    autoCreateClasses?: boolean;
    skipDuplicates?: boolean;
    rows: Array<{
      nis?: string;
      nisn?: string;
      nama: string;
      jenisKelamin?: 'L' | 'P';
      className?: string;
    }>;
  };

  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'Data siswa tidak boleh kosong.' });
    return;
  }

  const created: Student[] = [];
  let skippedCount = 0;
  let createdClassesCount = 0;

  const findOrCreateClassId = (rawClassName?: string): string | null => {
    const trimmed = String(rawClassName ?? '').trim();
    if (!trimmed) return classId || null;

    const normalized = trimmed.replace(/^kelas\s+/i, '').trim().toLowerCase();
    const existing = db.classes.find(
      (c) => c.nama.trim().toLowerCase() === normalized,
    );
    if (existing) return existing.id;

    if (!autoCreateClasses) return classId || null;

    const cleanName = trimmed.replace(/^kelas\s+/i, '').trim().slice(0, 40);
    const tingkatGuess = cleanName.split(/[-\s]/)[0] || 'VII';
    const newClass: Classroom = {
      id: makeId('cls'),
      nama: cleanName,
      tingkat: tingkatGuess.slice(0, 20),
      fase: db.config.faseDefault,
      waliKelas: '-',
    };
    db.classes.push(newClass);
    createdClassesCount += 1;
    return newClass.id;
  };

  for (const r of rows) {
    const cleanName = String(r.nama ?? '').trim().slice(0, 120);
    if (!cleanName) continue;

    const targetClassId = findOrCreateClassId(r.className);
    if (!targetClassId) {
      skippedCount += 1;
      continue;
    }

    const cleanNis = String(r.nis ?? '').trim().slice(0, 30);
    const cleanNisn = String(r.nisn ?? '').trim().slice(0, 30);

    if (skipDuplicates) {
      const isDuplicate = db.students.some((existing) => {
        if (cleanNisn && existing.nisn && existing.nisn === cleanNisn) {
          return true;
        }
        if (
          cleanNis &&
          existing.nis &&
          existing.nis === cleanNis &&
          existing.classId === targetClassId
        ) {
          return true;
        }
        return (
          existing.classId === targetClassId &&
          existing.nama.trim().toLowerCase() === cleanName.toLowerCase()
        );
      });
      if (isDuplicate) {
        skippedCount += 1;
        continue;
      }
    }

    const stu: Student = {
      id: makeId('stu'),
      nis: cleanNis,
      nisn: cleanNisn,
      nama: cleanName,
      jenisKelamin: r.jenisKelamin === 'P' ? 'P' : 'L',
      classId: targetClassId,
    };
    db.students.push(stu);
    created.push(stu);
  }

  saveDatabase(db);
  res.status(201).json({
    created,
    createdCount: created.length,
    skippedCount,
    createdClassesCount,
  });
});

app.put('/api/students/:id', (req, res) => {
  const { id } = req.params;
  const idx = db.students.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Siswa tidak ditemukan.' });
    return;
  }
  const { nis, nisn, nama, jenisKelamin, classId } = req.body as Partial<Student>;
  db.students[idx] = {
    ...db.students[idx],
    nis: nis !== undefined ? nis.trim().slice(0, 30) : db.students[idx].nis,
    nisn: nisn !== undefined ? nisn.trim().slice(0, 30) : db.students[idx].nisn,
    nama: nama !== undefined ? nama.trim().slice(0, 120) : db.students[idx].nama,
    jenisKelamin: jenisKelamin === 'P' ? 'P' : jenisKelamin === 'L' ? 'L' : db.students[idx].jenisKelamin,
    classId: classId ?? db.students[idx].classId,
  };
  saveDatabase(db);
  res.json(db.students[idx]);
});

app.delete('/api/students/:id', (req, res) => {
  const { id } = req.params;
  db.students = db.students.filter((s) => s.id !== id);
  db.grades = db.grades.filter((g) => g.studentId !== id);
  saveDatabase(db);
  res.json({ ok: true });
});

// Subjects CRUD
app.post('/api/subjects', (req, res) => {
  const body = req.body as Partial<Subject>;
  if (!body.nama || !body.nama.trim()) {
    res.status(400).json({ error: 'Nama mata pelajaran wajib diisi.' });
    return;
  }
  const item: Subject = {
    id: makeId('sub'),
    kode: String(body.kode ?? body.nama.slice(0, 3).toUpperCase()).trim().slice(0, 12),
    nama: body.nama.trim().slice(0, 80),
    guruPengampu: String(body.guruPengampu ?? '-').trim().slice(0, 100),
    nipGuru: String(body.nipGuru ?? '').trim().slice(0, 30),
    kktp: Math.max(0, Math.min(100, Number(body.kktp ?? 75))),
    bobotFormatif: Math.max(0, Math.min(100, Number(body.bobotFormatif ?? 30))),
    bobotSumatifLM: Math.max(0, Math.min(100, Number(body.bobotSumatifLM ?? 40))),
    bobotSumatifAkhir: Math.max(0, Math.min(100, Number(body.bobotSumatifAkhir ?? 30))),
    submittedClassIds: [],
  };
  db.subjects.push(item);
  saveDatabase(db);
  res.status(201).json(item);
});

app.put('/api/subjects/:id', (req, res) => {
  const { id } = req.params;
  const idx = db.subjects.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
    return;
  }
  const body = req.body as Partial<Subject>;
  db.subjects[idx] = {
    ...db.subjects[idx],
    kode: body.kode !== undefined ? body.kode.trim().slice(0, 12) : db.subjects[idx].kode,
    nama: body.nama !== undefined ? body.nama.trim().slice(0, 80) : db.subjects[idx].nama,
    guruPengampu: body.guruPengampu !== undefined ? body.guruPengampu.trim().slice(0, 100) : db.subjects[idx].guruPengampu,
    nipGuru: body.nipGuru !== undefined ? body.nipGuru.trim().slice(0, 30) : db.subjects[idx].nipGuru,
    kktp: body.kktp !== undefined ? Math.max(0, Math.min(100, Number(body.kktp))) : db.subjects[idx].kktp,
    bobotFormatif: body.bobotFormatif !== undefined ? Math.max(0, Math.min(100, Number(body.bobotFormatif))) : db.subjects[idx].bobotFormatif,
    bobotSumatifLM: body.bobotSumatifLM !== undefined ? Math.max(0, Math.min(100, Number(body.bobotSumatifLM))) : db.subjects[idx].bobotSumatifLM,
    bobotSumatifAkhir: body.bobotSumatifAkhir !== undefined ? Math.max(0, Math.min(100, Number(body.bobotSumatifAkhir))) : db.subjects[idx].bobotSumatifAkhir,
  };
  saveDatabase(db);
  res.json(db.subjects[idx]);
});

app.delete('/api/subjects/:id', (req, res) => {
  const { id } = req.params;
  db.subjects = db.subjects.filter((s) => s.id !== id);
  db.assessments = db.assessments.filter((a) => a.subjectId !== id);
  db.grades = db.grades.filter((g) => g.subjectId !== id);
  saveDatabase(db);
  res.json({ ok: true });
});

app.post('/api/subjects/:id/submit', (req, res) => {
  const { id } = req.params;
  const { classId, submitted } = req.body as { classId: string; submitted: boolean };
  const idx = db.subjects.findIndex((s) => s.id === id);
  if (idx === -1 || !classId) {
    res.status(404).json({ error: 'Mata pelajaran atau kelas tidak ditemukan.' });
    return;
  }
  const current = new Set(db.subjects[idx].submittedClassIds);
  if (submitted) {
    current.add(classId);
  } else {
    current.delete(classId);
  }
  db.subjects[idx].submittedClassIds = Array.from(current);
  saveDatabase(db);
  res.json(db.subjects[idx]);
});

// Assessment Columns CRUD
app.post('/api/assessments', (req, res) => {
  const body = req.body as Partial<AssessmentColumn>;
  if (!body.subjectId || !body.classId || !body.nama || !body.nama.trim()) {
    res.status(400).json({ error: 'Data komponen penilaian tidak lengkap.' });
    return;
  }
  const jenis =
    body.jenis === 'formatif' || body.jenis === 'sumatif_lm' || body.jenis === 'sumatif_akhir'
      ? body.jenis
      : 'formatif';

  const item: AssessmentColumn = {
    id: makeId('as'),
    subjectId: body.subjectId,
    classId: body.classId,
    jenis,
    nama: body.nama.trim().slice(0, 60),
    deskripsiTp: String(body.deskripsiTp ?? body.nama).trim().slice(0, 140),
    tanggal: String(body.tanggal ?? new Date().toISOString().slice(0, 10)),
  };
  db.assessments.push(item);
  saveDatabase(db);
  res.status(201).json(item);
});

app.put('/api/assessments/:id', (req, res) => {
  const { id } = req.params;
  const idx = db.assessments.findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Komponen penilaian tidak ditemukan.' });
    return;
  }
  const body = req.body as Partial<AssessmentColumn>;
  db.assessments[idx] = {
    ...db.assessments[idx],
    nama: body.nama !== undefined ? body.nama.trim().slice(0, 60) : db.assessments[idx].nama,
    deskripsiTp: body.deskripsiTp !== undefined ? body.deskripsiTp.trim().slice(0, 140) : db.assessments[idx].deskripsiTp,
    jenis:
      body.jenis === 'formatif' || body.jenis === 'sumatif_lm' || body.jenis === 'sumatif_akhir'
        ? body.jenis
        : db.assessments[idx].jenis,
    tanggal: body.tanggal !== undefined ? String(body.tanggal) : db.assessments[idx].tanggal,
  };
  saveDatabase(db);
  res.json(db.assessments[idx]);
});

app.delete('/api/assessments/:id', (req, res) => {
  const { id } = req.params;
  db.assessments = db.assessments.filter((a) => a.id !== id);
  db.grades = db.grades.map((g) => {
    if (id in g.scores) {
      const nextScores = { ...g.scores };
      delete nextScores[id];
      return { ...g, scores: nextScores };
    }
    return g;
  });
  saveDatabase(db);
  res.json({ ok: true });
});

// Batch save grades for a class + subject
app.put('/api/grades/batch', (req, res) => {
  const { classId, subjectId, records } = req.body as {
    classId: string;
    subjectId: string;
    records: Array<{
      studentId: string;
      scores: Record<string, number | null>;
      catatanGuru?: string;
    }>;
  };
  if (!classId || !subjectId || !Array.isArray(records)) {
    res.status(400).json({ error: 'Payload nilai tidak valid.' });
    return;
  }

  const now = new Date().toISOString();
  for (const rec of records) {
    const recordId = `${classId}__${subjectId}__${rec.studentId}`;
    const sanitizedScores: Record<string, number | null> = {};
    for (const [k, v] of Object.entries(rec.scores ?? {})) {
      if (v === null || v === undefined || Number.isNaN(Number(v))) {
        sanitizedScores[k] = null;
      } else {
        sanitizedScores[k] = Math.max(0, Math.min(100, Math.round(Number(v) * 10) / 10));
      }
    }

    const idx = db.grades.findIndex((g) => g.id === recordId);
    if (idx === -1) {
      db.grades.push({
        id: recordId,
        classId,
        subjectId,
        studentId: rec.studentId,
        scores: sanitizedScores,
        katrolScore: null,
        catatanGuru: String(rec.catatanGuru ?? '').slice(0, 300),
        updatedAt: now,
      });
    } else {
      db.grades[idx] = {
        ...db.grades[idx],
        scores: { ...db.grades[idx].scores, ...sanitizedScores },
        catatanGuru:
          rec.catatanGuru !== undefined
            ? String(rec.catatanGuru).slice(0, 300)
            : db.grades[idx].catatanGuru,
        updatedAt: now,
      };
    }
  }

  saveDatabase(db);
  res.json({ ok: true, updatedAt: now });
});

// Apply Katrol Nilai
app.post('/api/katrol/apply', (req, res) => {
  const {
    classId,
    subjectId,
    metode,
    params,
    updates,
    avgBefore,
    avgAfter,
    appliedBy,
  } = req.body as {
    classId: string;
    subjectId: string;
    metode: KatrolMethod;
    params: KatrolParams;
    updates: Array<{ studentId: string; katrolScore: number | null }>;
    avgBefore: number;
    avgAfter: number;
    appliedBy?: string;
  };

  if (!classId || !subjectId || !Array.isArray(updates)) {
    res.status(400).json({ error: 'Data katrol nilai tidak lengkap.' });
    return;
  }

  const now = new Date().toISOString();
  let affectedCount = 0;

  for (const item of updates) {
    const recordId = `${classId}__${subjectId}__${item.studentId}`;
    const idx = db.grades.findIndex((g) => g.id === recordId);
    const val =
      item.katrolScore === null || item.katrolScore === undefined
        ? null
        : Math.max(0, Math.min(100, Math.round(Number(item.katrolScore) * 10) / 10));

    if (idx === -1) {
      db.grades.push({
        id: recordId,
        classId,
        subjectId,
        studentId: item.studentId,
        scores: {},
        katrolScore: val,
        catatanGuru: '',
        updatedAt: now,
      });
    } else {
      db.grades[idx].katrolScore = val;
      db.grades[idx].updatedAt = now;
    }
    if (val !== null) affectedCount += 1;
  }

  const log: KatrolLog = {
    id: makeId('ktrl'),
    classId,
    subjectId,
    metode,
    params,
    affectedCount,
    avgBefore,
    avgAfter,
    appliedAt: now,
    appliedBy: String(appliedBy ?? db.config.wakaKurikulum),
  };
  db.katrolLogs.unshift(log);
  db.katrolLogs = db.katrolLogs.slice(0, 50);

  saveDatabase(db);
  res.json({ ok: true, log });
});

app.post('/api/katrol/reset', (req, res) => {
  const { classId, subjectId } = req.body as { classId: string; subjectId: string };
  if (!classId || !subjectId) {
    res.status(400).json({ error: 'Kelas dan mapel wajib dipilih.' });
    return;
  }
  const now = new Date().toISOString();
  db.grades = db.grades.map((g) => {
    if (g.classId === classId && g.subjectId === subjectId) {
      return { ...g, katrolScore: null, updatedAt: now };
    }
    return g;
  });
  saveDatabase(db);
  res.json({ ok: true });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SiKurma server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
