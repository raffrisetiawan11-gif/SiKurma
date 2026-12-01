export type AssessmentType = 'formatif' | 'sumatif_lm' | 'sumatif_akhir';

export type KatrolMethod = 'linear' | 'offset' | 'kktp_floor';

export type RoleMode = 'kurikulum' | 'guru';

export type ActiveTab =
  | 'dashboard'
  | 'input_nilai'
  | 'rekap_leger'
  | 'katrol_nilai'
  | 'master_data';

export interface SchoolConfig {
  namaSekolah: string;
  npsn: string;
  tahunAjaran: string;
  semester: 'Ganjil' | 'Genap';
  faseDefault: string;
  kepalaSekolah: string;
  wakaKurikulum: string;
}

export interface Classroom {
  id: string;
  nama: string;
  tingkat: string;
  fase: string;
  waliKelas: string;
}

export interface Student {
  id: string;
  nis: string;
  nisn: string;
  nama: string;
  jenisKelamin: 'L' | 'P';
  classId: string;
}

export interface Subject {
  id: string;
  kode: string;
  nama: string;
  guruPengampu: string;
  nipGuru: string;
  kktp: number;
  bobotFormatif: number;
  bobotSumatifLM: number;
  bobotSumatifAkhir: number;
  submittedClassIds: string[];
}

export interface AssessmentColumn {
  id: string;
  subjectId: string;
  classId: string;
  jenis: AssessmentType;
  nama: string;
  deskripsiTp: string;
  tanggal: string;
}

export interface GradeRecord {
  id: string;
  classId: string;
  subjectId: string;
  studentId: string;
  scores: Record<string, number | null>;
  katrolScore: number | null;
  catatanGuru: string;
  updatedAt: string;
}

export interface KatrolParams {
  minTarget: number;
  maxTarget: number;
  offsetPoints: number;
  maxCap: number;
}

export interface KatrolLog {
  id: string;
  classId: string;
  subjectId: string;
  metode: KatrolMethod;
  params: KatrolParams;
  affectedCount: number;
  avgBefore: number;
  avgAfter: number;
  appliedAt: string;
  appliedBy: string;
}

export interface DatabaseState {
  config: SchoolConfig;
  classes: Classroom[];
  students: Student[];
  subjects: Subject[];
  assessments: AssessmentColumn[];
  grades: GradeRecord[];
  katrolLogs: KatrolLog[];
}
