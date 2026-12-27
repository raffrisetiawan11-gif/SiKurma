export type AssessmentType =
  | 'formatif'
  | 'sumatif_lm'
  | 'sumatif_tengah'
  | 'sumatif_akhir';

export type KatrolMethod = 'linear' | 'offset' | 'kktp_floor';

export type RoleMode = 'kurikulum' | 'guru' | 'kepala_sekolah';

export type ActiveTab =
  | 'dashboard'
  | 'supervisi_kepsek'
  | 'sk_dokumen'
  | 'input_nilai'
  | 'jurnal_guru'
  | 'modul_ajar'
  | 'bank_soal'
  | 'jadwal_pelajaran'
  | 'prota_promes'
  | 'cp_atp_kktp'
  | 'rekap_leger'
  | 'absensi_wali'
  | 'kokurikuler_ekstra'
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
  kopInstansi1?: string;
  kopInstansi2?: string;
  kopAlamat?: string;
  kopKontak?: string;
  logoDinasDataUrl?: string;
  logoSekolahDataUrl?: string;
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
  isKokurikulerCoordinator?: boolean;
  isEkstrakurikulerCoordinator?: boolean;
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

export type WeekdayName =
  | 'Senin'
  | 'Selasa'
  | 'Rabu'
  | 'Kamis'
  | 'Jumat'
  | 'Sabtu';

export type TimetableBreakPlacement = 'before_period' | 'after_period';

export interface TimetableBreakRule {
  id: string;
  label: string;
  days: WeekdayName[];
  placement: TimetableBreakPlacement;
  periodNumber: number;
  durationMinutes: number;
  replacesTeachingPeriod?: boolean;
}

export interface TimetableSubjectLoad {
  id: string;
  classId: string;
  subjectId: string;
  jpPerMinggu: number;
  teacherName: string;
  teacherNip: string;
  maxConsecutiveJp: number;
}

export interface TimetableTeacherUnavailable {
  id: string;
  teacherKey: string;
  teacherName: string;
  day: WeekdayName;
  period: number; // 0 = entire day unavailable, 1..N = specific period unavailable
}

export interface TimetableSlotEntry {
  id: string;
  classId: string;
  day: WeekdayName;
  period: number;
  subjectId: string;
  subjectKode: string;
  subjectNama: string;
  teacherName: string;
  teacherNip: string;
  locked?: boolean;
}

export interface SchoolTimetable {
  days: WeekdayName[];
  dayPeriodCounts: Record<string, number>;
  startTime: string;
  periodDurationMinutes: number;
  dayStartTimes?: Record<string, string>;
  dayPeriodDurations?: Record<string, number>;
  scheduledClassIds?: string[];
  signCity?: string;
  signDate?: string;
  breaks: TimetableBreakRule[];
  loads: TimetableSubjectLoad[];
  unavailable: TimetableTeacherUnavailable[];
  slots: TimetableSlotEntry[];
  updatedBy?: string;
  updatedAt?: string;
}

export interface EffectiveWeekMonth {
  monthIndex: number;
  monthName: string;
  totalWeeks: number;
  nonEffectiveWeeks: number[];
  nonEffectiveReasons: Record<string, string>;
}

export interface SemesterWeekConfig {
  semester: 'Ganjil' | 'Genap';
  jpPerMinggu: number;
  cadanganJp: number;
  months: EffectiveWeekMonth[];
}

export interface ProtaAtpItem {
  id: string;
  semester: 'Ganjil' | 'Genap';
  kodeTp: string;
  elemenCp: string;
  tujuanPembelajaran: string;
  materiPokok: string;
  alokasiJp: number;
  profilLulusan: string;
  weekAllocations: Record<string, number>;
}

export interface ProtaPromesPlan {
  id: string;
  subjectId: string;
  subjectNama: string;
  tingkat: '7' | '8' | '9';
  fase: string;
  tahunAjaran: string;
  cpSummary: string;
  ganjilConfig: SemesterWeekConfig;
  genapConfig: SemesterWeekConfig;
  items: ProtaAtpItem[];
  guruUid: string;
  guruNama: string;
  guruNip: string;
  createdAt: string;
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
  timetable?: SchoolTimetable;
  protaPromesPlans?: ProtaPromesPlan[];
  cpAtpKktpPlans?: CpAtpKktpPlan[];
  supervisionReviews?: SupervisionReview[];
  skDocuments?: SkDocument[];
  activityPrograms?: ActivityProgram[];
  activityAttendances?: ActivityAttendanceRecord[];
  activityJournals?: ActivityJournalEntry[];
}

export type ActivityType = 'kokurikuler' | 'ekstrakurikuler';

export type ActivityAttendanceStatus = 'H' | 'I' | 'S' | 'A';

export interface ActivityAttendanceItem {
  status: ActivityAttendanceStatus;
  note?: string;
}

export interface ActivityProgram {
  id: string;
  type: ActivityType;
  nama: string;
  jadwal: string;
  deskripsi: string;
  materiList: string[];
  teacherNames: string[];
  teacherEmails: string[];
  studentIds: string[];
  tahunAjaran: string;
  semester: 'Ganjil' | 'Genap';
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityAttendanceRecord {
  id: string;
  programId: string;
  programNama: string;
  type: ActivityType;
  tanggal: string;
  records: Record<string, ActivityAttendanceItem>;
  presentCount: number;
  izinCount: number;
  sakitCount: number;
  alpaCount: number;
  recordedByUid: string;
  recordedByNama: string;
  updatedAt: string;
}

export interface ActivityJournalEntry {
  id: string;
  programId: string;
  programNama: string;
  type: ActivityType;
  tanggal: string;
  pertemuanKe: number;
  materi: string;
  uraianKegiatan: string;
  tindakLanjut: string;
  teacherNames: string[];
  presentCount: number;
  izinCount: number;
  sakitCount: number;
  alpaCount: number;
  fotoDataUrl?: string;
  createdByUid: string;
  createdByNama: string;
  createdAt: string;
  updatedAt: string;
}

export type SkDocCategory = 'sk_pembagian_tugas' | 'surat_tugas' | 'lainnya';

export type SkAudienceType = 'all' | 'selected';

export interface SkDocument {
  id: string;
  judul: string;
  nomorSk: string;
  kategori: SkDocCategory;
  tanggalSk: string;
  tahunAjaran: string;
  semester: 'Ganjil' | 'Genap';
  keterangan: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  fileDataUrl: string;
  audienceType: SkAudienceType;
  targetEmails: string[];
  targetTeacherNames: string[];
  uploadedByUid: string;
  uploadedByNama: string;
  createdAt: string;
  updatedAt: string;
}

export type SupervisionTargetType = 'jurnal' | 'nilai';

export type SupervisionStatus = 'disetujui' | 'revisi';

export interface SupervisionReview {
  id: string;
  targetType: SupervisionTargetType;
  targetId: string;
  classId: string;
  subjectId: string;
  guruUid: string;
  guruNama: string;
  status: SupervisionStatus;
  catatan: string;
  reviewerUid: string;
  reviewerNama: string;
  reviewerRole: 'kepala_sekolah' | 'kurikulum';
  createdAt: string;
  updatedAt: string;
}

export interface CpElemenItem {
  id: string;
  nama: string;
  deskripsi: string;
}

export type KktpMethodType =
  | 'interval_nilai'
  | 'rubrik_4_level'
  | 'deskripsi_kriteria';

export interface AtpDistribusiItem {
  id: string;
  elemenCp: string;
  semester: 'Ganjil' | 'Genap';
  kodeTp: string;
  tujuanPembelajaran: string;
  materiPokok: string;
  alokasiJp: number;
  profilLulusan: string;
  kktpIndikator: string;
  rubrikPerluBimbingan: string;
  rubrikCukup: string;
  rubrikBaik: string;
  rubrikSangatBaik: string;
}

export interface KktpIntervalBand {
  id: string;
  rentang: string;
  predikat: string;
  tuntas: boolean;
  tindakLanjut: string;
}

export type CoverLayoutTheme =
  | 'klasik_bingkai'
  | 'modern_split'
  | 'editorial_kanvas'
  | 'nusantara_formal';

export type CoverAccentColor =
  | 'teal'
  | 'navy'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'slate';

export type CoverImagePresetKey =
  | 'akademik_nusantara'
  | 'sains_inovasi'
  | 'literasi_klasik'
  | 'kreatif_merdeka'
  | 'custom'
  | 'none';

export interface TeacherCoverConfig {
  judulUtama: string;
  subJudul: string;
  namaInstansi: string;
  namaSekolah: string;
  fase: string;
  semesterLabel: string;
  tahunAjaran: string;
  kota: string;
  kepalaSekolah: string;
  nipKepalaSekolah: string;
  theme: CoverLayoutTheme;
  accentColor: CoverAccentColor;
  imageKey: CoverImagePresetKey;
  customImageDataUrl: string;
  catatanCover: string;
  showKopLogos: boolean;
}

export interface CpAtpKktpPlan {
  id: string;
  subjectId: string;
  subjectNama: string;
  tingkat: '7' | '8' | '9';
  fase: string;
  tahunAjaran: string;
  referensiRegulasi: string;
  cpElemen: CpElemenItem[];
  atpItems: AtpDistribusiItem[];
  kktpThreshold: number;
  kktpMethod: KktpMethodType;
  kktpIntervals: KktpIntervalBand[];
  cover: TeacherCoverConfig;
  guruUid: string;
  guruNama: string;
  guruNip: string;
  createdAt: string;
  updatedAt: string;
}
