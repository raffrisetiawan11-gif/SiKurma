import type {
  AssessmentColumn,
  Classroom,
  DatabaseState,
  GradeRecord,
  SchoolConfig,
  Student,
  Subject,
} from '../types/curriculum.ts';

export function createInitialState(): DatabaseState {
  const now = new Date().toISOString();

  const config: SchoolConfig = {
    namaSekolah: 'SMP Negeri 1 Nusantara',
    npsn: '20532148',
    tahunAjaran: '2026/2027',
    semester: 'Ganjil',
    faseDefault: 'Fase D',
    kepalaSekolah: 'Drs. Hendra Wijaya, M.Pd.',
    nipKepalaSekolah: '196905141994121002',
    wakaKurikulum: 'Raffri Setiawan, S.Pd., M.Pd.',
    nipWakaKurikulum: '198904122019031004',
  };

  const classes: Classroom[] = [
    {
      id: 'cls-7a',
      nama: 'VII-A',
      tingkat: 'VII',
      fase: 'Fase D',
      waliKelas: 'Siti Aminah, S.Pd.',
      nipWaliKelas: '198607152014022003',
    },
    {
      id: 'cls-7b',
      nama: 'VII-B',
      tingkat: 'VII',
      fase: 'Fase D',
      waliKelas: 'Budi Santoso, S.Pd.',
      nipWaliKelas: '198208172009021005',
    },
    {
      id: 'cls-8a',
      nama: 'VIII-A',
      tingkat: 'VIII',
      fase: 'Fase D',
      waliKelas: 'Dewi Lestari, M.Pd.',
      nipWaliKelas: '198503212011012007',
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
      id: 'sub-pp',
      kode: 'PPKn',
      nama: 'Pendidikan Pancasila',
      guruPengampu: 'Budi Santoso, S.Pd.',
      nipGuru: '198208172009021005',
      kktp: 75,
      bobotFormatif: 30,
      bobotSumatifLM: 30,
      bobotSumatifTengah: 20,
      bobotSumatifAkhir: 20,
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
      bobotSumatifLM: 30,
      bobotSumatifTengah: 20,
      bobotSumatifAkhir: 20,
      submittedClassIds: ['cls-7a', 'cls-7b'],
    },
    {
      id: 'sub-mat',
      kode: 'MAT',
      nama: 'Matematika',
      guruPengampu: 'Raffri Setiawan, S.Pd.',
      nipGuru: '198904122019031004',
      kktp: 75,
      bobotFormatif: 30,
      bobotSumatifLM: 30,
      bobotSumatifTengah: 20,
      bobotSumatifAkhir: 20,
      submittedClassIds: ['cls-7a'],
    },
    {
      id: 'sub-ipa',
      kode: 'IPA',
      nama: 'Ilmu Pengetahuan Alam',
      guruPengampu: 'Dr. Wahyu Pratama, M.Si.',
      nipGuru: '198411032010011011',
      kktp: 75,
      bobotFormatif: 30,
      bobotSumatifLM: 30,
      bobotSumatifTengah: 20,
      bobotSumatifAkhir: 20,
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
      bobotSumatifLM: 30,
      bobotSumatifTengah: 20,
      bobotSumatifAkhir: 20,
      submittedClassIds: [],
    },
  ];

  const assessments: AssessmentColumn[] = [
    { id: 'as-mat-7a-f1', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Bilangan Bulat', deskripsiTp: 'operasi hitung bilangan bulat', tanggal: '2026-08-14' },
    { id: 'as-mat-7a-f2', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 2: Aljabar Dasar', deskripsiTp: 'penyederhanaan bentuk aljabar', tanggal: '2026-09-10' },
    { id: 'as-mat-7a-s1', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Bilangan', deskripsiTp: 'pemecahan masalah bilangan rasional', tanggal: '2026-09-24' },
    { id: 'as-mat-7a-s2', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 2: Aljabar', deskripsiTp: 'persamaan linear satu variabel', tanggal: '2026-10-28' },
    { id: 'as-mat-7a-sas', subjectId: 'sub-mat', classId: 'cls-7a', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-25' },

    { id: 'as-ind-7a-f1', subjectId: 'sub-bind', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Teks Deskripsi', deskripsiTp: 'identifikasi struktur teks deskripsi', tanggal: '2026-08-18' },
    { id: 'as-ind-7a-f2', subjectId: 'sub-bind', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 2: Puisi Rakyat', deskripsiTp: 'menulis pantun dan gurindam', tanggal: '2026-09-15' },
    { id: 'as-ind-7a-s1', subjectId: 'sub-bind', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Teks Deskripsi', deskripsiTp: 'menyajikan teks deskripsi lisan dan tulis', tanggal: '2026-09-28' },
    { id: 'as-ind-7a-sas', subjectId: 'sub-bind', classId: 'cls-7a', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-26' },

    { id: 'as-ipa-7a-f1', subjectId: 'sub-ipa', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Pengukuran', deskripsiTp: 'pengukuran besaran pokok dan turunan', tanggal: '2026-08-20' },
    { id: 'as-ipa-7a-s1', subjectId: 'sub-ipa', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Zat & Perubahannya', deskripsiTp: 'analisis perubahan fisika dan kimia', tanggal: '2026-10-05' },
    { id: 'as-ipa-7a-sas', subjectId: 'sub-ipa', classId: 'cls-7a', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-27' },

    { id: 'as-ing-7a-f1', subjectId: 'sub-bing', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Self Introduction', deskripsiTp: 'memperkenalkan diri secara lisan', tanggal: '2026-08-22' },
    { id: 'as-ing-7a-s1', subjectId: 'sub-bing', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Daily Routines', deskripsiTp: 'menyusun teks deskriptif rutinitas harian', tanggal: '2026-10-12' },

    { id: 'as-pp-7a-f1', subjectId: 'sub-pp', classId: 'cls-7a', jenis: 'formatif', nama: 'TP 1: Sejarah Pancasila', deskripsiTp: 'kronologi perumusan Pancasila', tanggal: '2026-08-25' },
    { id: 'as-pp-7a-s1', subjectId: 'sub-pp', classId: 'cls-7a', jenis: 'sumatif_lm', nama: 'LM 1: Norma & UUD 1945', deskripsiTp: 'penerapan norma dalam kehidupan bermasyarakat', tanggal: '2026-10-15' },
    { id: 'as-pp-7a-sas', subjectId: 'sub-pp', classId: 'cls-7a', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-28' },

    { id: 'as-ind-7b-f1', subjectId: 'sub-bind', classId: 'cls-7b', jenis: 'formatif', nama: 'TP 1: Teks Deskripsi', deskripsiTp: 'identifikasi struktur teks deskripsi', tanggal: '2026-08-19' },
    { id: 'as-ind-7b-s1', subjectId: 'sub-bind', classId: 'cls-7b', jenis: 'sumatif_lm', nama: 'LM 1: Teks Deskripsi', deskripsiTp: 'menyajikan teks deskripsi', tanggal: '2026-09-29' },
    { id: 'as-ind-7b-sas', subjectId: 'sub-bind', classId: 'cls-7b', jenis: 'sumatif_akhir', nama: 'SAS Ganjil', deskripsiTp: 'capaian sumatif akhir semester', tanggal: '2026-11-26' },
  ];

  const mat7aScores: [number, number, number, number, number][] = [
    [86, 84, 82, 80, 78],
    [92, 90, 88, 91, 89],
    [68, 65, 62, 64, 60],
    [80, 78, 76, 79, 75],
    [72, 70, 68, 71, 66],
    [88, 86, 85, 84, 82],
    [64, 62, 58, 60, 56],
    [90, 92, 89, 88, 86],
    [76, 74, 72, 75, 70],
    [84, 82, 80, 83, 81],
    [70, 68, 66, 67, 64],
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
