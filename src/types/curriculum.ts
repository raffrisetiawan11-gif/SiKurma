export type AssessmentType =
  | 'formatif'
  | 'sumatif_lm'
  | 'sumatif_tengah'
  | 'sumatif_akhir';

export type KatrolMethod = 'linear' | 'offset' | 'kktp_floor';

export type RoleMode = 'kurikulum' | 'guru';

export type ActiveTab =
  | 'dashboard'
  | 'input_nilai'
  | 'jurnal_guru'
  | 'modul_ajar'
  | 'rekap_leger'
  | 'absensi_wali'
  | 'rapor_pts'
  | 'katrol_nilai'
  | 'master_data';

export interface SchoolConfig {
  namaSekolah: string;
  npsn: string;
  tahunAjaran: string;
  semester: 'Ganjil' | 'Genap';
  faseDefault: string;
  kepalaSekolah: string;
  nipKepalaSekolah?: string;
  wakaKurikulum: string;
  nipWakaKurikulum?: string;
  kota?: string;
  tanggalRaporPts?: string;
}

export interface Classroom {
  id: string;
  nama: string;
  tingkat: string;
  fase: string;
  waliKelas: string;
  nipWaliKelas?: string;
}

export interface Student {
  id: string;
  noAbsen?: number;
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
  bobotSumatifTengah?: number;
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

export interface PtsStudentMeta {
  sakit: number;
  izin: number;
  alpha: number;
  catatanWali: string;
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

export interface UserAccount {
  id: string;
  username: string;
  email?: string;
  nama: string;
  nip?: string;
  role: RoleMode;
  subjectIds: string[];
  /** Optional explicit per-class subject pairs formatted as `${classId}__${subjectId}` */
  teachingAssignments?: string[];
  waliClassId: string;
  active: boolean;
  claimedUid?: string | null;
  createdAt: string;
}

export interface AuthStatus {
  initialized: boolean;
  hasUsers: boolean;
  envPasscodeConfigured: boolean;
}

export type JournalAbsentStatus = 'S' | 'I' | 'A';

export interface JournalAbsentStudent {
  studentId: string;
  nama: string;
  noAbsen?: number;
  status: JournalAbsentStatus;
}

export interface TeacherJournalEntry {
  id: string;
  classId: string;
  subjectId: string;
  tanggal: string;
  jamKe: string;
  tp: string;
  materi: string;
  kegiatanPembelajaran: string;
  absentStudents: JournalAbsentStudent[];
  catatanKendala?: string;
  refleksiTindakLanjut?: string;
  fotoDataUrl: string;
  guruUid: string;
  guruNama: string;
  guruNip: string;
  createdAt: string;
  updatedAt: string;
}

export type DailyAttendanceStatus = 'S' | 'I' | 'A';

export interface DailyAttendanceRecord {
  pairId: string;
  classId: string;
  tanggal: string;
  records: Record<string, DailyAttendanceStatus>;
  recordedByUid: string;
  recordedByNama: string;
  updatedAt: string;
}

export type LearningModelType =
  | 'Problem-Based Learning (PBL)'
  | 'Project-Based Learning (PjBL)'
  | 'Discovery Learning'
  | 'Inquiry Learning'
  | 'Cooperative Learning';

export interface BankTpActivityVariation {
  label: string;
  pendahuluan: string;
  inti: string;
  penutup: string;
}

export interface BankTpItem {
  id: string;
  tingkat: '7' | '8' | '9';
  subjectId: string;
  subjectNama: string;
  semester: 'Ganjil' | 'Genap';
  kodeTp?: string;
  tp: string;
  materi: string;
  kegiatanVariasi: BankTpActivityVariation[];
  source: 'ai' | 'modul_ajar' | 'manual';
  fromCloud?: boolean;
  createdAt: string;
}

export interface TeachingModule {
  id: string;
  tingkat: '7' | '8' | '9';
  fase: string;
  subjectId: string;
  subjectNama: string;
  semester: 'Ganjil' | 'Genap';
  tahunAjaran: string;
  alokasiJp: string;
  modelPembelajaran: LearningModelType;
  kompetensiAwal: string;
  profilPelajarPancasila: string[];
  saranaPrasarana: string;
  targetPesertaDidik: string;
  topikMateri: string;
  tujuanPembelajaran: string;
  pemahamanBermakna: string;
  pertanyaanPemantik: string[];
  kegiatanPendahuluan: string;
  kegiatanInti: string;
  kegiatanPenutup: string;
  asesmenDiagnostik: string;
  asesmenFormatif: string;
  asesmenSumatif: string;
  rubrikPenilaian: string;
  kktpDeskripsi: string;
  lkpdJudul: string;
  lkpdPetunjuk: string;
  lkpdTugas: string;
  guruUid: string;
  guruNama: string;
  guruNip: string;
  createdAt: string;
  updatedAt: string;
}

export interface CurriculumTpEntry {
  id: string;
  tingkat: '7' | '8' | '9';
  semester: 'Ganjil' | 'Genap';
  kodeTp: string;
  materi: string;
  tp: string;
  alokasiJp: string;
  source: 'ai' | 'manual' | 'modul_ajar';
}

export interface SubjectCurriculum {
  subjectId: string;
  cpFaseD: string;
  tps: CurriculumTpEntry[];
  updatedByNama: string;
  updatedAt: string;
}

export interface DatabaseState {
  config: SchoolConfig;
  classes: Classroom[];
  students: Student[];
  subjects: Subject[];
  assessments: AssessmentColumn[];
  grades: GradeRecord[];
  katrolLogs: KatrolLog[];
  ptsMeta?: Record<string, PtsStudentMeta>;
  users?: UserAccount[];
  journals?: TeacherJournalEntry[];
  dailyAttendance?: Record<string, DailyAttendanceRecord>;
  teachingModules?: TeachingModule[];
  subjectCurriculums?: Record<string, SubjectCurriculum>;
}
