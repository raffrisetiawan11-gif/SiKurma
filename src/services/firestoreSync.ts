import type { User as FirebaseUser } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { createInitialState } from '../data/initialSeed.ts';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
} from '../firebase.ts';
import type {
  ActivityAttendanceItem,
  ActivityAttendanceRecord,
  ActivityAttendanceStatus,
  ActivityJournalEntry,
  ActivityProgram,
  ActivityType,
  AssessmentColumn,
  Classroom,
  CpAtpKktpPlan,
  DailyAttendanceRecord,
  DailyAttendanceStatus,
  DatabaseState,
  GradeRecord,
  KatrolLog,
  KatrolMethod,
  KatrolParams,
  LearningModelType,
  ProtaPromesPlan,
  PtsStudentMeta,
  RoleMode,
  SchoolConfig,
  SchoolTimetable,
  SkAudienceType,
  SkDocCategory,
  SkDocument,
  Student,
  Subject,
  SupervisionReview,
  SupervisionStatus,
  SupervisionTargetType,
  TeacherJournalEntry,
  TeachingModule,
  TimetableBreakRule,
  TimetableSlotEntry,
  TimetableSubjectLoad,
  TimetableTeacherUnavailable,
  UserAccount,
  WeekdayName,
} from '../types/curriculum.ts';
import { validateAndNormalizeDatabase } from '../utils/backupValidation.ts';
import {
  sanitizeAtpDistribusiItems,
  sanitizeCpElemenList,
  sanitizeKktpIntervals,
  sanitizeKktpMethod,
  sanitizeTeacherCoverConfig,
} from '../utils/cpAtpKktpData.ts';
import {
  sanitizeProtaAtpItems,
  sanitizeSemesterWeekConfig,
} from '../utils/protaPromesData.ts';
import { normalizeTimetableForDb } from '../utils/timetableScheduler.ts';
import {
  backfillEmptySubjectsAndClasses,
  fillMissingAssessmentsForPairs,
} from '../utils/defaultAssessments.ts';
import { sortClasses } from '../utils/classOrder.ts';
import {
  normalizeNoAbsen,
  sortStudentsByAbsen,
} from '../utils/studentOrder.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'raffri.setiawan11@guru.smp.belajar.id';

export class StaffAccessError extends Error {
  code: 'UNREGISTERED_STAFF' | 'INACTIVE_STAFF' | 'UNVERIFIED_EMAIL';
  email: string;

  constructor(
    code: 'UNREGISTERED_STAFF' | 'INACTIVE_STAFF' | 'UNVERIFIED_EMAIL',
    email: string,
    message: string,
  ) {
    super(message);
    this.name = 'StaffAccessError';
    this.code = code;
    this.email = email;
  }
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function sha256Hex(raw: string): Promise<string> {
  const normalized = raw.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : makeId(fallbackPrefix);
}

function sanitizeLogoDataUrl(raw: unknown): string {
  const val = String(raw ?? '').trim();
  if (!val) return '';
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val)) return '';
  return val.length <= 180000 ? val : '';
}

function sanitizeConfig(cfg: SchoolConfig): Omit<SchoolConfig, never> {
  return {
    namaSekolah: (String(cfg.namaSekolah ?? 'Sekolah').trim().slice(0, 120) || 'Sekolah'),
    npsn: String(cfg.npsn ?? '').trim().slice(0, 30),
    tahunAjaran: (String(cfg.tahunAjaran ?? '2026/2027').trim().slice(0, 30) || '2026/2027'),
    semester: cfg.semester === 'Genap' ? 'Genap' : 'Ganjil',
    faseDefault: String(cfg.faseDefault ?? 'Fase D').trim().slice(0, 30),
    kepalaSekolah: String(cfg.kepalaSekolah ?? '').trim().slice(0, 120),
    nipKepalaSekolah: String(cfg.nipKepalaSekolah ?? '').trim().slice(0, 40),
    wakaKurikulum: String(cfg.wakaKurikulum ?? '').trim().slice(0, 120),
    nipWakaKurikulum: String(cfg.nipWakaKurikulum ?? '').trim().slice(0, 40),
    kota: String(cfg.kota ?? '').trim().slice(0, 80),
    tanggalRaporPts: String(cfg.tanggalRaporPts ?? '').trim().slice(0, 40),
    kopInstansi1: String(cfg.kopInstansi1 ?? '').trim().slice(0, 140),
    kopInstansi2: String(cfg.kopInstansi2 ?? '').trim().slice(0, 140),
    kopAlamat: String(cfg.kopAlamat ?? '').trim().slice(0, 220),
    kopKontak: String(cfg.kopKontak ?? '').trim().slice(0, 180),
    logoDinasDataUrl: sanitizeLogoDataUrl(cfg.logoDinasDataUrl),
    logoSekolahDataUrl: sanitizeLogoDataUrl(cfg.logoSekolahDataUrl),
  };
}

function sanitizeClass(cls: Classroom): Classroom {
  return {
    id: sanitizeId(cls.id, 'cls'),
    nama: (String(cls.nama ?? 'Kelas').trim().slice(0, 40) || 'Kelas'),
    tingkat: String(cls.tingkat ?? 'VII').trim().slice(0, 20),
    fase: String(cls.fase ?? 'Fase D').trim().slice(0, 30),
    waliKelas: String(cls.waliKelas ?? '-').trim().slice(0, 100),
    nipWaliKelas: String(cls.nipWaliKelas ?? '').trim().slice(0, 40),
  };
}

interface SubjectWeightsStored {
  kktp?: number;
  bobotFormatif: number;
  bobotSumatifLM: number;
  bobotSumatifTengah: number;
  bobotSumatifAkhir: number;
}

function clampWeightNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, n));
}

function buildSubjectWeights(sub: {
  kktp?: number;
  bobotFormatif: number;
  bobotSumatifLM: number;
  bobotSumatifTengah?: number;
  bobotSumatifAkhir: number;
}): SubjectWeightsStored {
  const weights: SubjectWeightsStored = {
    bobotFormatif: clampWeightNumber(sub.bobotFormatif, 30),
    bobotSumatifLM: clampWeightNumber(sub.bobotSumatifLM, 30),
    bobotSumatifTengah: clampWeightNumber(sub.bobotSumatifTengah, 0),
    bobotSumatifAkhir: clampWeightNumber(sub.bobotSumatifAkhir, 20),
  };
  if (typeof sub.kktp === 'number' && Number.isFinite(sub.kktp)) {
    weights.kktp = clampWeightNumber(sub.kktp, 75);
  }
  return weights;
}

function sanitizeNip(raw?: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/^nip\.?\s*:?\s*/i, '')
    .slice(0, 40);
}

function normalizeNameKey(raw?: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned || cleaned === '-') return '';
  return cleaned.toLowerCase();
}

function sanitizeSubject(sub: Subject): Subject {
  return {
    id: sanitizeId(sub.id, 'sub'),
    kode: String(sub.kode ?? sub.nama.slice(0, 3).toUpperCase()).trim().slice(0, 12),
    nama: (String(sub.nama ?? 'Mapel').trim().slice(0, 80) || 'Mapel'),
    guruPengampu: String(sub.guruPengampu ?? '-').trim().slice(0, 100),
    nipGuru: sanitizeNip(sub.nipGuru),
    kktp: Math.max(0, Math.min(100, Number(sub.kktp ?? 75))),
    bobotFormatif: Math.max(0, Math.min(100, Number(sub.bobotFormatif ?? 30))),
    bobotSumatifLM: Math.max(0, Math.min(100, Number(sub.bobotSumatifLM ?? 40))),
    bobotSumatifTengah: Math.max(0, Math.min(100, Number(sub.bobotSumatifTengah ?? 0))),
    bobotSumatifAkhir: Math.max(0, Math.min(100, Number(sub.bobotSumatifAkhir ?? 30))),
    submittedClassIds: [],
  };
}

function sanitizeStudent(stu: Student): Student {
  const cleanAbsen = normalizeNoAbsen(stu.noAbsen);
  return {
    id: sanitizeId(stu.id, 'stu'),
    ...(cleanAbsen !== undefined ? { noAbsen: cleanAbsen } : {}),
    nis: String(stu.nis ?? '').trim().slice(0, 30),
    nisn: String(stu.nisn ?? '').trim().slice(0, 30),
    nama: (String(stu.nama ?? 'Siswa').trim().slice(0, 120) || 'Siswa'),
    jenisKelamin: stu.jenisKelamin === 'P' ? 'P' : 'L',
    classId: sanitizeId(stu.classId, 'cls'),
  };
}

function sanitizeAssessment(a: AssessmentColumn): AssessmentColumn {
  const jenis =
    a.jenis === 'formatif' ||
    a.jenis === 'sumatif_lm' ||
    a.jenis === 'sumatif_tengah' ||
    a.jenis === 'sumatif_akhir'
      ? a.jenis
      : 'formatif';
  return {
    id: sanitizeId(a.id, 'as'),
    subjectId: sanitizeId(a.subjectId, 'sub'),
    classId: sanitizeId(a.classId, 'cls'),
    jenis,
    nama: (String(a.nama ?? 'Penilaian').trim().slice(0, 60) || 'Penilaian'),
    deskripsiTp: String(a.deskripsiTp ?? '').trim().slice(0, 140),
    tanggal: String(a.tanggal ?? new Date().toISOString().slice(0, 10)).slice(0, 20),
  };
}

function sanitizeScoresMap(scores: Record<string, number | null>): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(scores ?? {})) {
    if (v === null || v === undefined || Number.isNaN(Number(v))) {
      out[k] = null;
    } else {
      out[k] = Math.max(0, Math.min(100, Math.round(Number(v) * 10) / 10));
    }
  }
  return out;
}

function sanitizePtsMeta(meta?: Partial<PtsStudentMeta>): PtsStudentMeta {
  return {
    sakit: Math.max(0, Math.min(365, Math.round(Number(meta?.sakit ?? 0)) || 0)),
    izin: Math.max(0, Math.min(365, Math.round(Number(meta?.izin ?? 0)) || 0)),
    alpha: Math.max(0, Math.min(365, Math.round(Number(meta?.alpha ?? 0)) || 0)),
    catatanWali: String(meta?.catatanWali ?? '').trim().slice(0, 600),
  };
}

interface StaffInviteDoc {
  id: string;
  email: string;
  nama: string;
  nip?: string;
  role: RoleMode;
  subjectIds: string[];
  teachingAssignments?: string[];
  waliClassId: string;
  isKokurikulerCoordinator?: boolean;
  isEkstrakurikulerCoordinator?: boolean;
  active: boolean;
}

interface StaffDirectoryEntry {
  id: string;
  email: string;
  nama: string;
  nip?: string;
  role: RoleMode;
  subjectIds: string[];
  teachingAssignments?: string[];
  waliClassId: string;
  isKokurikulerCoordinator?: boolean;
  isEkstrakurikulerCoordinator?: boolean;
  active: boolean;
  claimedUid?: string | null;
  createdAt: string;
}

interface GradeEntryStored {
  scores: Record<string, number | null>;
  catatanGuru: string;
  updatedAt?: string;
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

function sanitizeTeachingAssignmentsList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean || clean.length > 260 || !clean.includes('__')) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 300) break;
    }
  }
  return out;
}

function sameOptionalStringArray(a?: string[], b?: string[]): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return sameStringArray(a, b);
}

function deriveSubjectIdsFromPairs(
  assignments: string[],
  knownSubjectIds: string[] = [],
): string[] {
  const out = new Set<string>();
  for (const pair of assignments) {
    const matchedKnown = knownSubjectIds.find((sid) => pair.endsWith(`__${sid}`));
    if (matchedKnown) {
      out.add(matchedKnown);
      continue;
    }
    const idx = pair.indexOf('__');
    if (idx > 0) {
      const sid = pair.slice(idx + 2).trim();
      if (sid) out.add(sid);
    }
  }
  return Array.from(out).slice(0, 50);
}

function isPermissionDeniedError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

export async function resolveSignedInStaff(
  firebaseUser: FirebaseUser,
): Promise<{ user: UserAccount; inviteId: string | null }> {
  const emailLower = (firebaseUser.email ?? '').trim().toLowerCase();
  if (!emailLower || !firebaseUser.emailVerified) {
    throw new StaffAccessError(
      'UNVERIFIED_EMAIL',
      emailLower,
      'Akun Google Anda belum terverifikasi. Gunakan akun Belajar.id atau Gmail yang aktif.',
    );
  }

  const uid = firebaseUser.uid;
  const isBootstrapped = emailLower === BOOTSTRAPPED_ADMIN_EMAIL;
  const profilePath = `userProfiles/${uid}`;
  const profileRef = doc(db, 'userProfiles', uid);

  let profileSnap;
  try {
    profileSnap = await getDoc(profileRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  if (isBootstrapped) {
    const defaultName = (firebaseUser.displayName ?? 'Urusan Kurikulum').trim().slice(0, 120) || 'Urusan Kurikulum';
    if (!profileSnap.exists()) {
      try {
        await setDoc(profileRef, {
          uid,
          email: emailLower,
          nama: defaultName,
          role: 'kurikulum',
          subjectIds: [],
          waliClassId: '',
          inviteId: 'bootstrapped-admin',
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, profilePath);
      }
    }
    const adminRef = doc(db, 'admins', uid);
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          nama: profileSnap.exists() ? String(profileSnap.data().nama ?? defaultName).slice(0, 120) : defaultName,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }

    const pData = profileSnap.exists() ? profileSnap.data() : null;
    return {
      inviteId: null,
      user: {
        id: uid,
        username: emailLower.split('@')[0] || 'kurikulum',
        email: emailLower,
        nama: String(pData?.nama ?? defaultName),
        nip: sanitizeNip(pData?.nip),
        role: 'kurikulum',
        subjectIds: [],
        waliClassId: '',
        active: true,
        claimedUid: uid,
        createdAt: new Date().toISOString(),
      },
    };
  }

  const emailHash = await sha256Hex(emailLower);
  const invitePath = `staffAccess/${emailHash}`;
  const inviteRef = doc(db, 'staffAccess', emailHash);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      throw new StaffAccessError(
        'UNREGISTERED_STAFF',
        emailLower,
        `Email Google (${emailLower}) belum terdaftar di daftar guru SiKurma. Minta Urusan Kurikulum menambahkan email ini di Master Data → Akun Pengguna.`,
      );
    }
    handleFirestoreError(err, OperationType.GET, invitePath);
  }

  if (!inviteSnap.exists()) {
    throw new StaffAccessError(
      'UNREGISTERED_STAFF',
      emailLower,
      `Email Google (${emailLower}) belum terdaftar di daftar guru SiKurma. Minta Urusan Kurikulum menambahkan email ini di Master Data → Akun Pengguna.`,
    );
  }

  const invite = inviteSnap.data() as StaffInviteDoc;
  if (!invite.active) {
    throw new StaffAccessError(
      'INACTIVE_STAFF',
      emailLower,
      `Akun (${emailLower}) sedang dinonaktifkan oleh Urusan Kurikulum.`,
    );
  }

  const rawInviteSubjects = Array.isArray(invite.subjectIds)
    ? invite.subjectIds.filter((v): v is string => typeof v === 'string' && v.length > 0).slice(0, 50)
    : [];
  const rawInviteAssignments = Array.isArray(invite.teachingAssignments)
    ? invite.teachingAssignments.filter((v): v is string => typeof v === 'string').slice(0, 300)
    : undefined;
  const cleanInviteAssignments = sanitizeTeachingAssignmentsList(rawInviteAssignments);
  const cleanWaliClassId = String(invite.waliClassId ?? '').slice(0, 128);
  const cleanNama =
    String(invite.nama || firebaseUser.displayName || emailLower.split('@')[0])
      .trim()
      .slice(0, 120) || 'Guru';
  const rawInviteNip = typeof invite.nip === 'string' ? invite.nip.slice(0, 40) : '';
  const cleanRole: RoleMode =
    invite.role === 'kurikulum'
      ? 'kurikulum'
      : invite.role === 'kepala_sekolah'
        ? 'kepala_sekolah'
        : 'guru';

  if (!profileSnap.exists()) {
    try {
      await setDoc(profileRef, {
        uid,
        email: emailLower,
        nama: cleanNama,
        nip: rawInviteNip,
        role: cleanRole,
        subjectIds: rawInviteSubjects,
        ...(rawInviteAssignments !== undefined
          ? { teachingAssignments: rawInviteAssignments }
          : {}),
        waliClassId: cleanWaliClassId,
        inviteId: emailHash,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, profilePath);
    }
  } else {
    const existing = profileSnap.data();
    const existingNip = typeof existing.nip === 'string' ? existing.nip : '';
    const existingAssignments = Array.isArray(existing.teachingAssignments)
      ? existing.teachingAssignments.filter((v): v is string => typeof v === 'string')
      : undefined;
    const needsSync =
      existing.inviteId !== emailHash ||
      existing.nama !== cleanNama ||
      existingNip !== rawInviteNip ||
      existing.role !== cleanRole ||
      existing.waliClassId !== cleanWaliClassId ||
      existing.active !== invite.active ||
      !sameStringArray(
        Array.isArray(existing.subjectIds) ? existing.subjectIds : [],
        rawInviteSubjects,
      ) ||
      !sameOptionalStringArray(existingAssignments, rawInviteAssignments);
    if (needsSync) {
      try {
        const updatePayload: Record<string, unknown> = {
          inviteId: emailHash,
          nama: cleanNama,
          nip: rawInviteNip,
          role: cleanRole,
          subjectIds: rawInviteSubjects,
          waliClassId: cleanWaliClassId,
          active: invite.active,
          updatedAt: serverTimestamp(),
        };
        if (rawInviteAssignments !== undefined) {
          updatePayload.teachingAssignments = rawInviteAssignments;
        } else if ('teachingAssignments' in existing) {
          updatePayload.teachingAssignments = deleteField();
        }
        await updateDoc(profileRef, updatePayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, profilePath);
      }
    }
  }

  if (cleanRole === 'kurikulum') {
    const adminRef = doc(db, 'admins', uid);
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          nama: cleanNama,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }
  }

  return {
    inviteId: emailHash,
    user: {
      id: uid,
      username: emailLower.split('@')[0] || 'guru',
      email: emailLower,
      nama: cleanNama,
      nip: sanitizeNip(rawInviteNip),
      role: cleanRole,
      subjectIds: rawInviteSubjects,
      ...(cleanInviteAssignments !== undefined
        ? { teachingAssignments: cleanInviteAssignments }
        : {}),
      waliClassId: cleanWaliClassId,
      isKokurikulerCoordinator: invite.isKokurikulerCoordinator === true,
      isEkstrakurikulerCoordinator: invite.isEkstrakurikulerCoordinator === true,
      active: invite.active,
      claimedUid: uid,
      createdAt: new Date().toISOString(),
    },
  };
}

interface BatchWriteOp {
  type: 'set' | 'delete';
  ref: ReturnType<typeof doc>;
  data?: Record<string, unknown>;
}

async function commitChunkedOperations(ops: BatchWriteOp[], contextPath: string): Promise<void> {
  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const slice = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of slice) {
      if (op.type === 'delete') {
        batch.delete(op.ref);
      } else if (op.data) {
        batch.set(op.ref, op.data);
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, contextPath);
    }
  }
}

export async function seedFullDatabaseToFirestore(
  rawState: DatabaseState,
  previousDb?: DatabaseState | null,
): Promise<void> {
  const state = validateAndNormalizeDatabase(rawState);
  backfillEmptySubjectsAndClasses(state, makeId);

  const ops: BatchWriteOp[] = [];
  const ts = serverTimestamp();

  ops.push({
    type: 'set',
    ref: doc(db, 'school', 'config'),
    data: { ...sanitizeConfig(state.config), updatedAt: ts },
  });

  const classesMap: Record<string, Classroom> = {};
  const studentsByClass: Record<string, Record<string, Student>> = {};
  const ptsByClass: Record<string, Record<string, PtsStudentMeta>> = {};

  for (const rawCls of state.classes.slice(0, 60)) {
    const cls = sanitizeClass(rawCls);
    classesMap[cls.id] = cls;
    studentsByClass[cls.id] = {};
    ptsByClass[cls.id] = {};
  }

  for (const rawStu of state.students) {
    const stu = sanitizeStudent(rawStu);
    if (!studentsByClass[stu.classId]) continue;
    if (Object.keys(studentsByClass[stu.classId]).length >= 200) continue;
    studentsByClass[stu.classId][stu.id] = stu;
  }

  for (const [stuId, rawMeta] of Object.entries(state.ptsMeta ?? {})) {
    const ownerStu = state.students.find((s) => s.id === stuId);
    if (!ownerStu || !ptsByClass[ownerStu.classId]) continue;
    if (Object.keys(ptsByClass[ownerStu.classId]).length >= 200) continue;
    ptsByClass[ownerStu.classId][stuId] = sanitizePtsMeta(rawMeta);
  }

  const subjectsMap: Record<string, Subject> = {};
  const subjectOrder: string[] = [];
  const assessmentsBySubject: Record<string, Record<string, AssessmentColumn>> = {};
  const submittedBySubject: Record<string, string[]> = {};

  for (const rawSub of state.subjects.slice(0, 60)) {
    const cleanSub = sanitizeSubject(rawSub);
    subjectsMap[cleanSub.id] = cleanSub;
    subjectOrder.push(cleanSub.id);
    assessmentsBySubject[cleanSub.id] = {};
    submittedBySubject[cleanSub.id] = Array.isArray(rawSub.submittedClassIds)
      ? rawSub.submittedClassIds
          .filter((cid) => Boolean(classesMap[cid]))
          .slice(0, 60)
      : [];
  }

  for (const rawAs of state.assessments) {
    const asCol = sanitizeAssessment(rawAs);
    if (!assessmentsBySubject[asCol.subjectId]) continue;
    if (Object.keys(assessmentsBySubject[asCol.subjectId]).length >= 600) continue;
    assessmentsBySubject[asCol.subjectId][asCol.id] = asCol;
  }

  ops.push({
    type: 'set',
    ref: doc(db, 'school', 'catalog'),
    data: {
      classes: classesMap,
      subjects: subjectsMap,
      subjectOrder,
      updatedAt: ts,
    },
  });

  ops.push({
    type: 'set',
    ref: doc(db, 'school', 'katrolLogs'),
    data: {
      items: (state.katrolLogs ?? []).slice(0, 50),
      updatedAt: ts,
    },
  });

  for (const classId of Object.keys(classesMap)) {
    ops.push({
      type: 'set',
      ref: doc(db, 'classStudents', classId),
      data: {
        classId,
        students: studentsByClass[classId] ?? {},
        updatedAt: ts,
      },
    });
    ops.push({
      type: 'set',
      ref: doc(db, 'classPtsMeta', classId),
      data: {
        classId,
        records: ptsByClass[classId] ?? {},
        updatedAt: ts,
      },
    });
  }

  for (const subjectId of Object.keys(subjectsMap)) {
    ops.push({
      type: 'set',
      ref: doc(db, 'subjectData', subjectId),
      data: {
        subjectId,
        assessments: assessmentsBySubject[subjectId] ?? {},
        submittedClassIds: submittedBySubject[subjectId] ?? [],
        weights: buildSubjectWeights(subjectsMap[subjectId]),
        updatedAt: ts,
      },
    });
  }

  // Partition grades per {classId}__{subjectId}
  const gradeBuckets: Record<
    string,
    {
      classId: string;
      subjectId: string;
      records: Record<string, GradeEntryStored>;
      katrolScores: Record<string, number | null>;
    }
  > = {};

  for (const rawGrade of state.grades) {
    if (!classesMap[rawGrade.classId] || !subjectsMap[rawGrade.subjectId]) continue;
    const pairId = `${rawGrade.classId}__${rawGrade.subjectId}`;
    if (!gradeBuckets[pairId]) {
      gradeBuckets[pairId] = {
        classId: rawGrade.classId,
        subjectId: rawGrade.subjectId,
        records: {},
        katrolScores: {},
      };
    }
    gradeBuckets[pairId].records[rawGrade.studentId] = {
      scores: sanitizeScoresMap(rawGrade.scores),
      catatanGuru: String(rawGrade.catatanGuru ?? '').trim().slice(0, 300),
      updatedAt: rawGrade.updatedAt || new Date().toISOString(),
    };
    if (rawGrade.katrolScore !== null && rawGrade.katrolScore !== undefined) {
      gradeBuckets[pairId].katrolScores[rawGrade.studentId] = Math.max(
        0,
        Math.min(100, Math.round(Number(rawGrade.katrolScore) * 10) / 10),
      );
    }
  }

  for (const [pairId, bucket] of Object.entries(gradeBuckets)) {
    ops.push({
      type: 'set',
      ref: doc(db, 'classSubjectGrades', pairId),
      data: {
        classId: bucket.classId,
        subjectId: bucket.subjectId,
        records: bucket.records,
        katrolScores: bucket.katrolScores,
        updatedAt: ts,
      },
    });
  }

  // Delete obsolete docs from previous state on restore
  if (previousDb) {
    for (const oldCls of previousDb.classes) {
      if (!classesMap[oldCls.id]) {
        ops.push({ type: 'delete', ref: doc(db, 'classStudents', oldCls.id) });
        ops.push({ type: 'delete', ref: doc(db, 'classPtsMeta', oldCls.id) });
      }
    }
    for (const oldSub of previousDb.subjects) {
      if (!subjectsMap[oldSub.id]) {
        ops.push({ type: 'delete', ref: doc(db, 'subjectData', oldSub.id) });
      }
    }
    const existingPairs = new Set(
      previousDb.grades.map((g) => `${g.classId}__${g.subjectId}`),
    );
    for (const pairId of existingPairs) {
      if (!gradeBuckets[pairId]) {
        ops.push({ type: 'delete', ref: doc(db, 'classSubjectGrades', pairId) });
      }
    }
  }

  await commitChunkedOperations(ops, 'school/seed');
}

export async function ensureInitialFirestoreDatabase(
  firebaseUser: FirebaseUser,
  isAdminUser: boolean,
): Promise<void> {
  const cfgRef = doc(db, 'school', 'config');
  let cfgSnap;
  try {
    cfgSnap = await getDoc(cfgRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'school/config');
  }
  if (cfgSnap.exists()) return;

  if (!isAdminUser) {
    return;
  }

  let initialState: DatabaseState | null = null;
  try {
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch('/api/bootstrap-db', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const contentType = res.headers.get('content-type') ?? '';
    if (res.ok && contentType.includes('application/json')) {
      const json: unknown = await res.json();
      initialState = validateAndNormalizeDatabase(json);
    }
  } catch {
    // Running on static host (e.g. Vercel) without AI Studio local data file
  }

  if (!initialState) {
    initialState = createInitialState();
  }

  await seedFullDatabaseToFirestore(initialState);
}

export function subscribeSchoolState(params: {
  currentUser: UserAccount;
  inviteId: string | null;
  onStateChange: (state: DatabaseState) => void;
  onUserChange: (nextUser: UserAccount) => void;
  onRevoked: (reason: string) => void;
  onError: (err: Error) => void;
}): () => void {
  const { currentUser, inviteId, onStateChange, onUserChange, onRevoked, onError } = params;

  let disposed = false;
  let activeRole: RoleMode = currentUser.role;
  let activeWaliClassId: string = currentUser.waliClassId ?? '';
  let configData: SchoolConfig | null = null;
  let catalogLoaded = false;
  let classesMap: Record<string, Classroom> = {};
  let subjectsMap: Record<string, Subject> = {};
  let subjectOrder: string[] = [];
  let katrolLogs: KatrolLog[] = [];
  let staffList: UserAccount[] = [];
  let timetableData: SchoolTimetable | undefined = undefined;

  const studentsByClass: Record<string, Record<string, Student>> = {};
  const ptsByClass: Record<string, Record<string, PtsStudentMeta>> = {};
  const assessmentsBySubject: Record<string, Record<string, AssessmentColumn>> = {};
  const submittedBySubject: Record<string, string[]> = {};
  const weightsBySubject: Record<string, SubjectWeightsStored> = {};
  const gradesByPair: Record<
    string,
    {
      classId: string;
      subjectId: string;
      records: Record<string, GradeEntryStored>;
      katrolScores: Record<string, number | null>;
    }
  > = {};

  const classSubs = new Map<string, Unsubscribe[]>();
  const dailyAttSubs = new Map<string, Unsubscribe>();
  const subjectSubs = new Map<string, Unsubscribe>();
  const gradeSubs = new Map<string, Unsubscribe>();
  const journalSubs = new Map<string, Unsubscribe>();
  const journalsByBucket = new Map<string, TeacherJournalEntry[]>();
  const moduleSubs = new Map<string, Unsubscribe>();
  const modulesByBucket = new Map<string, TeachingModule[]>();
  const protaPromesSubs = new Map<string, Unsubscribe>();
  const protaPromesByBucket = new Map<string, ProtaPromesPlan[]>();
  const cpAtpKktpSubs = new Map<string, Unsubscribe>();
  const cpAtpKktpByBucket = new Map<string, CpAtpKktpPlan[]>();
  const supervisionSubs = new Map<string, Unsubscribe>();
  const supervisionByBucket = new Map<string, SupervisionReview[]>();
  const skDocumentSubs = new Map<string, Unsubscribe>();
  const skDocumentsByBucket = new Map<string, SkDocument[]>();
  const activityProgramSubs = new Map<string, Unsubscribe>();
  const activityProgramsByBucket = new Map<string, ActivityProgram[]>();
  const activityAttendanceSubs = new Map<string, Unsubscribe>();
  const activityAttendancesByBucket = new Map<string, ActivityAttendanceRecord[]>();
  const activityJournalSubs = new Map<string, Unsubscribe>();
  const activityJournalsByBucket = new Map<string, ActivityJournalEntry[]>();
  const dailyAttendanceByClass = new Map<string, Record<string, DailyAttendanceRecord>>();
  const rootSubs: Unsubscribe[] = [];

  const parseSupervisionReviewDoc = (
    id: string,
    d: Record<string, unknown>,
  ): SupervisionReview => {
    const targetType: SupervisionTargetType =
      d.targetType === 'nilai' ? 'nilai' : 'jurnal';
    const status: SupervisionStatus =
      d.status === 'revisi' ? 'revisi' : 'disetujui';
    const reviewerRole: 'kepala_sekolah' | 'kurikulum' =
      d.reviewerRole === 'kepala_sekolah' ? 'kepala_sekolah' : 'kurikulum';
    return {
      id: String(d.id ?? id),
      targetType,
      targetId: String(d.targetId ?? '').slice(0, 128),
      classId: String(d.classId ?? '').slice(0, 128),
      subjectId: String(d.subjectId ?? '').slice(0, 128),
      guruUid: String(d.guruUid ?? '').slice(0, 128),
      guruNama: String(d.guruNama ?? '').slice(0, 120),
      status,
      catatan: String(d.catatan ?? '').slice(0, 1000),
      reviewerUid: String(d.reviewerUid ?? '').slice(0, 128),
      reviewerNama: String(d.reviewerNama ?? '').slice(0, 120),
      reviewerRole,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  };

  const toIsoString = (val: unknown): string => {
    if (val instanceof Timestamp) return val.toDate().toISOString();
    if (
      typeof val === 'object' &&
      val !== null &&
      'toDate' in val &&
      typeof (val as { toDate?: unknown }).toDate === 'function'
    ) {
      return (val as { toDate: () => Date }).toDate().toISOString();
    }
    return typeof val === 'string' ? val : '';
  };

  const parseJournalDoc = (id: string, d: Record<string, unknown>): TeacherJournalEntry => {
    const rawAbsent = Array.isArray(d.absentStudents) ? d.absentStudents : [];
    const absentStudents = rawAbsent
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .slice(0, 60)
      .map((item) => {
        const status: 'S' | 'I' | 'A' =
          item.status === 'S' || item.status === 'I' || item.status === 'A'
            ? item.status
            : 'A';
        const noAbsen = normalizeNoAbsen(item.noAbsen);
        return {
          studentId: String(item.studentId ?? ''),
          nama: String(item.nama ?? '').slice(0, 120),
          ...(noAbsen !== undefined ? { noAbsen } : {}),
          status,
        };
      });

    return {
      id: String(d.id ?? id),
      classId: String(d.classId ?? ''),
      subjectId: String(d.subjectId ?? ''),
      tanggal: String(d.tanggal ?? '').slice(0, 10),
      jamKe: String(d.jamKe ?? '').slice(0, 30),
      tp: String(d.tp ?? '').slice(0, 400),
      materi: String(d.materi ?? '').slice(0, 240),
      kegiatanPembelajaran: String(d.kegiatanPembelajaran ?? '').slice(0, 2000),
      absentStudents,
      catatanKendala: typeof d.catatanKendala === 'string' ? d.catatanKendala.slice(0, 1000) : '',
      refleksiTindakLanjut:
        typeof d.refleksiTindakLanjut === 'string' ? d.refleksiTindakLanjut.slice(0, 1000) : '',
      fotoDataUrl: String(d.fotoDataUrl ?? ''),
      guruUid: String(d.guruUid ?? ''),
      guruNama: String(d.guruNama ?? '').slice(0, 120),
      guruNip: sanitizeNip(d.guruNip),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  };

  const parseTeachingModuleDoc = (id: string, d: Record<string, unknown>): TeachingModule => {
    const tingkatRaw = String(d.tingkat ?? '7');
    const tingkat: '7' | '8' | '9' =
      tingkatRaw === '8' || tingkatRaw === '9' ? tingkatRaw : '7';
    const validModel: LearningModelType =
      d.modelPembelajaran === 'Project-Based Learning (PjBL)' ||
      d.modelPembelajaran === 'Discovery Learning' ||
      d.modelPembelajaran === 'Inquiry Learning' ||
      d.modelPembelajaran === 'Cooperative Learning'
        ? d.modelPembelajaran
        : 'Problem-Based Learning (PBL)';
    return {
      id: String(d.id ?? id),
      tingkat,
      fase: String(d.fase ?? 'Fase D').slice(0, 30),
      subjectId: String(d.subjectId ?? ''),
      subjectNama: String(d.subjectNama ?? '').slice(0, 120),
      semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
      tahunAjaran: String(d.tahunAjaran ?? '').slice(0, 30),
      alokasiJp: String(d.alokasiJp ?? '2 JP').slice(0, 80),
      modelPembelajaran: validModel,
      kompetensiAwal: String(d.kompetensiAwal ?? '').slice(0, 2000),
      profilPelajarPancasila: Array.isArray(d.profilPelajarPancasila)
        ? d.profilPelajarPancasila.map((v) => String(v ?? '').slice(0, 120)).filter(Boolean).slice(0, 8)
        : [],
      saranaPrasarana: String(d.saranaPrasarana ?? '').slice(0, 2000),
      targetPesertaDidik: String(d.targetPesertaDidik ?? '').slice(0, 2000),
      topikMateri: String(d.topikMateri ?? '').slice(0, 240),
      tujuanPembelajaran: String(d.tujuanPembelajaran ?? '').slice(0, 1200),
      pemahamanBermakna: String(d.pemahamanBermakna ?? '').slice(0, 2000),
      pertanyaanPemantik: Array.isArray(d.pertanyaanPemantik)
        ? d.pertanyaanPemantik.map((v) => String(v ?? '').slice(0, 400)).filter(Boolean).slice(0, 10)
        : [],
      kegiatanPendahuluan: String(d.kegiatanPendahuluan ?? '').slice(0, 4000),
      kegiatanInti: String(d.kegiatanInti ?? '').slice(0, 8000),
      kegiatanPenutup: String(d.kegiatanPenutup ?? '').slice(0, 4000),
      asesmenDiagnostik: String(d.asesmenDiagnostik ?? '').slice(0, 3000),
      asesmenFormatif: String(d.asesmenFormatif ?? '').slice(0, 3000),
      asesmenSumatif: String(d.asesmenSumatif ?? '').slice(0, 3000),
      rubrikPenilaian: String(d.rubrikPenilaian ?? '').slice(0, 6000),
      kktpDeskripsi: String(d.kktpDeskripsi ?? '').slice(0, 3000),
      lkpdJudul: String(d.lkpdJudul ?? '').slice(0, 240),
      lkpdPetunjuk: String(d.lkpdPetunjuk ?? '').slice(0, 3000),
      lkpdTugas: String(d.lkpdTugas ?? '').slice(0, 8000),
      guruUid: String(d.guruUid ?? ''),
      guruNama: String(d.guruNama ?? '').slice(0, 120),
      guruNip: sanitizeNip(d.guruNip),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  };

  const parseProtaPromesPlanDoc = (id: string, d: Record<string, unknown>): ProtaPromesPlan => {
    const tingkatRaw = String(d.tingkat ?? '7');
    const tingkat: '7' | '8' | '9' =
      tingkatRaw === '8' || tingkatRaw === '9' ? tingkatRaw : '7';
    return {
      id: String(d.id ?? id),
      subjectId: String(d.subjectId ?? ''),
      subjectNama: String(d.subjectNama ?? '').slice(0, 120),
      tingkat,
      fase: String(d.fase ?? 'Fase D').slice(0, 30),
      tahunAjaran: String(d.tahunAjaran ?? '').slice(0, 30),
      cpSummary: String(d.cpSummary ?? '').slice(0, 6000),
      ganjilConfig: sanitizeSemesterWeekConfig(d.ganjilConfig, 'Ganjil'),
      genapConfig: sanitizeSemesterWeekConfig(d.genapConfig, 'Genap'),
      items: sanitizeProtaAtpItems(d.items),
      guruUid: String(d.guruUid ?? ''),
      guruNama: String(d.guruNama ?? '').slice(0, 120),
      guruNip: sanitizeNip(d.guruNip),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  };

  const parseCpAtpKktpPlanDoc = (id: string, d: Record<string, unknown>): CpAtpKktpPlan => {
    const tingkatRaw = String(d.tingkat ?? '7');
    const tingkat: '7' | '8' | '9' =
      tingkatRaw === '8' || tingkatRaw === '9' ? tingkatRaw : '7';
    const kktpThreshold = Math.max(40, Math.min(95, Math.round(Number(d.kktpThreshold) || 75)));
    return {
      id: String(d.id ?? id),
      subjectId: String(d.subjectId ?? ''),
      subjectNama: String(d.subjectNama ?? '').slice(0, 120),
      tingkat,
      fase: String(d.fase ?? 'Fase D').slice(0, 30),
      tahunAjaran: String(d.tahunAjaran ?? '').slice(0, 30),
      referensiRegulasi: String(d.referensiRegulasi ?? '').slice(0, 240),
      cpElemen: sanitizeCpElemenList(d.cpElemen),
      atpItems: sanitizeAtpDistribusiItems(d.atpItems),
      kktpThreshold,
      kktpMethod: sanitizeKktpMethod(d.kktpMethod),
      kktpIntervals: sanitizeKktpIntervals(d.kktpIntervals, kktpThreshold),
      cover: sanitizeTeacherCoverConfig(d.cover),
      guruUid: String(d.guruUid ?? ''),
      guruNama: String(d.guruNama ?? '').slice(0, 120),
      guruNip: sanitizeNip(d.guruNip),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  };

  const parseSkDocumentDoc = (id: string, d: Record<string, unknown>): SkDocument => {
    const rawCat = String(d.kategori ?? 'sk_pembagian_tugas');
    const kategori: SkDocCategory =
      rawCat === 'surat_tugas' || rawCat === 'lainnya' ? rawCat : 'sk_pembagian_tugas';
    const audienceType: SkAudienceType = d.audienceType === 'selected' ? 'selected' : 'all';
    const semester: 'Ganjil' | 'Genap' = d.semester === 'Genap' ? 'Genap' : 'Ganjil';
    return {
      id: String(d.id ?? id),
      judul: String(d.judul ?? '').slice(0, 200),
      nomorSk: String(d.nomorSk ?? '').slice(0, 120),
      kategori,
      tanggalSk: String(d.tanggalSk ?? '').slice(0, 20),
      tahunAjaran: String(d.tahunAjaran ?? '').slice(0, 30),
      semester,
      keterangan: String(d.keterangan ?? '').slice(0, 1000),
      fileName: String(d.fileName ?? 'dokumen.pdf').slice(0, 200),
      mimeType: String(d.mimeType ?? 'application/pdf').slice(0, 140),
      fileSizeBytes: Math.max(0, Number(d.fileSizeBytes ?? 0)),
      fileDataUrl: String(d.fileDataUrl ?? ''),
      audienceType,
      targetEmails: Array.isArray(d.targetEmails)
        ? d.targetEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean)
        : [],
      targetTeacherNames: Array.isArray(d.targetTeacherNames)
        ? d.targetTeacherNames.map((n) => String(n).trim()).filter(Boolean)
        : [],
      uploadedByUid: String(d.uploadedByUid ?? ''),
      uploadedByNama: String(d.uploadedByNama ?? '').slice(0, 120),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  };

  const forwardError = (err: unknown, path: string) => {
    if (disposed) return;
    try {
      handleFirestoreError(err, OperationType.GET, path);
    } catch (wrapped) {
      onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const emitState = () => {
    if (disposed || !configData || !catalogLoaded) return;
    const classes = sortClasses(Object.values(classesMap));
    const orderedIds = [
      ...subjectOrder.filter((id) => Boolean(subjectsMap[id])),
      ...Object.keys(subjectsMap).filter((id) => !subjectOrder.includes(id)),
    ];
    const subjects: Subject[] = orderedIds.map((id) => {
      const base = subjectsMap[id];
      const w = weightsBySubject[id];
      return {
        ...base,
        ...(w
          ? {
              ...(typeof w.kktp === 'number' ? { kktp: w.kktp } : {}),
              bobotFormatif: w.bobotFormatif,
              bobotSumatifLM: w.bobotSumatifLM,
              bobotSumatifTengah: w.bobotSumatifTengah,
              bobotSumatifAkhir: w.bobotSumatifAkhir,
            }
          : {}),
        submittedClassIds: submittedBySubject[id] ?? [],
      };
    });
    const students: Student[] = [];
    for (const cls of classes) {
      const classList = Object.values(studentsByClass[cls.id] ?? {}).map((s) =>
        sanitizeStudent({ ...s, classId: s.classId || cls.id }),
      );
      students.push(...sortStudentsByAbsen(classList));
    }
    const ptsMeta: Record<string, PtsStudentMeta> = {};
    for (const cls of classes) {
      Object.assign(ptsMeta, ptsByClass[cls.id] ?? {});
    }
    const assessments: AssessmentColumn[] = [];
    for (const sub of subjects) {
      assessments.push(...Object.values(assessmentsBySubject[sub.id] ?? {}));
    }
    const grades: GradeRecord[] = [];
    for (const bucket of Object.values(gradesByPair)) {
      const studentIds = new Set([
        ...Object.keys(bucket.records ?? {}),
        ...Object.keys(bucket.katrolScores ?? {}),
      ]);
      for (const stuId of studentIds) {
        const rec = bucket.records[stuId];
        const katrol =
          stuId in (bucket.katrolScores ?? {})
            ? bucket.katrolScores[stuId]
            : null;
        grades.push({
          id: `${bucket.classId}__${bucket.subjectId}__${stuId}`,
          classId: bucket.classId,
          subjectId: bucket.subjectId,
          studentId: stuId,
          scores: rec?.scores ?? {},
          katrolScore: katrol ?? null,
          catatanGuru: rec?.catatanGuru ?? '',
          updatedAt: rec?.updatedAt ?? '',
        });
      }
    }

    const journalMap = new Map<string, TeacherJournalEntry>();
    for (const list of journalsByBucket.values()) {
      for (const j of list) {
        journalMap.set(j.id, j);
      }
    }
    const journals = Array.from(journalMap.values()).sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      if (a.updatedAt !== b.updatedAt) return b.updatedAt.localeCompare(a.updatedAt);
      return b.id.localeCompare(a.id);
    });

    const dailyAttendance: Record<string, DailyAttendanceRecord> = {};
    for (const bucket of dailyAttendanceByClass.values()) {
      Object.assign(dailyAttendance, bucket);
    }

    const moduleMap = new Map<string, TeachingModule>();
    for (const list of modulesByBucket.values()) {
      for (const mod of list) {
        moduleMap.set(mod.id, mod);
      }
    }
    const teachingModules = Array.from(moduleMap.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );

    const protaPromesMap = new Map<string, ProtaPromesPlan>();
    for (const list of protaPromesByBucket.values()) {
      for (const plan of list) {
        protaPromesMap.set(plan.id, plan);
      }
    }
    const protaPromesPlans = Array.from(protaPromesMap.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );

    const cpAtpKktpMap = new Map<string, CpAtpKktpPlan>();
    for (const list of cpAtpKktpByBucket.values()) {
      for (const plan of list) {
        cpAtpKktpMap.set(plan.id, plan);
      }
    }
    const cpAtpKktpPlans = Array.from(cpAtpKktpMap.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );

    const reviewMap = new Map<string, SupervisionReview>();
    for (const list of supervisionByBucket.values()) {
      for (const rv of list) {
        reviewMap.set(rv.id, rv);
      }
    }
    const supervisionReviews = Array.from(reviewMap.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );

    const skDocMap = new Map<string, SkDocument>();
    for (const list of skDocumentsByBucket.values()) {
      for (const item of list) {
        skDocMap.set(item.id, item);
      }
    }
    const skDocuments = Array.from(skDocMap.values()).sort((a, b) => {
      const dateCmp = (b.tanggalSk || '').localeCompare(a.tanggalSk || '');
      if (dateCmp !== 0) return dateCmp;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    const activityProgramMap = new Map<string, ActivityProgram>();
    for (const list of activityProgramsByBucket.values()) {
      for (const item of list) activityProgramMap.set(item.id, item);
    }
    const activityPrograms = Array.from(activityProgramMap.values()).sort((a, b) => {
      if (a.type !== b.type) return a.type.localeCompare(b.type);
      return a.nama.localeCompare(b.nama, 'id');
    });

    const activityAttendanceMap = new Map<string, ActivityAttendanceRecord>();
    for (const list of activityAttendancesByBucket.values()) {
      for (const item of list) activityAttendanceMap.set(item.id, item);
    }
    const activityAttendances = Array.from(activityAttendanceMap.values()).sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    const activityJournalMap = new Map<string, ActivityJournalEntry>();
    for (const list of activityJournalsByBucket.values()) {
      for (const item of list) activityJournalMap.set(item.id, item);
    }
    const activityJournals = Array.from(activityJournalMap.values()).sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      if (a.pertemuanKe !== b.pertemuanKe) return b.pertemuanKe - a.pertemuanKe;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    onStateChange({
      config: configData,
      classes,
      students,
      subjects,
      assessments,
      grades,
      katrolLogs,
      ptsMeta,
      users: staffList,
      journals,
      dailyAttendance,
      teachingModules,
      ...(timetableData ? { timetable: timetableData } : {}),
      protaPromesPlans,
      cpAtpKktpPlans,
      supervisionReviews,
      skDocuments,
      activityPrograms,
      activityAttendances,
      activityJournals,
    });
  };

  const syncDynamicListeners = () => {
    const classIds = Object.keys(classesMap);
    const subjectIds = Object.keys(subjectsMap);

    // Cleanup removed classes
    for (const [cid, unsubs] of classSubs.entries()) {
      if (!classesMap[cid]) {
        unsubs.forEach((u) => u());
        classSubs.delete(cid);
        delete studentsByClass[cid];
        delete ptsByClass[cid];
        dailyAttendanceByClass.delete(cid);
      }
    }

    // Add missing classes
    for (const cid of classIds) {
      if (!classSubs.has(cid)) {
        const unsubStudents = onSnapshot(
          doc(db, 'classStudents', cid),
          (snap) => {
            if (snap.exists()) {
              studentsByClass[cid] = (snap.data().students ?? {}) as Record<string, Student>;
            } else {
              studentsByClass[cid] = {};
            }
            emitState();
          },
          (err) => forwardError(err, `classStudents/${cid}`),
        );
        const unsubPts = onSnapshot(
          doc(db, 'classPtsMeta', cid),
          (snap) => {
            if (snap.exists()) {
              ptsByClass[cid] = (snap.data().records ?? {}) as Record<string, PtsStudentMeta>;
            } else {
              ptsByClass[cid] = {};
            }
            emitState();
          },
          (err) => forwardError(err, `classPtsMeta/${cid}`),
        );
        classSubs.set(cid, [unsubStudents, unsubPts]);
      }
    }

    // Scope daily attendance list queries strictly to kurikulum, kepala_sekolah, or the teacher's waliClassId
    const desiredDailyClassIds = new Set<string>(
      classIds.filter(
        (cid) =>
          activeRole === 'kurikulum' ||
          activeRole === 'kepala_sekolah' ||
          (Boolean(activeWaliClassId) && cid === activeWaliClassId),
      ),
    );
    for (const [cid, unsub] of dailyAttSubs.entries()) {
      if (!desiredDailyClassIds.has(cid)) {
        unsub();
        dailyAttSubs.delete(cid);
        dailyAttendanceByClass.delete(cid);
      }
    }
    for (const cid of desiredDailyClassIds) {
      if (!dailyAttSubs.has(cid)) {
        const unsubDaily = onSnapshot(
          query(
            collection(db, 'classDailyAttendance'),
            where('classId', '==', cid),
            limit(120),
          ),
          (snap) => {
            const bucket: Record<string, DailyAttendanceRecord> = {};
            for (const d of snap.docs) {
              const raw = d.data() as Record<string, unknown>;
              const rawRecords = (raw.records ?? {}) as Record<string, unknown>;
              const cleanRecs: Record<string, DailyAttendanceStatus> = {};
              for (const [stuId, st] of Object.entries(rawRecords)) {
                if (st === 'S' || st === 'I' || st === 'A') {
                  cleanRecs[stuId] = st;
                }
              }
              bucket[d.id] = {
                pairId: d.id,
                classId: String(raw.classId ?? cid),
                tanggal: String(raw.tanggal ?? '').slice(0, 10),
                records: cleanRecs,
                recordedByUid: String(raw.recordedByUid ?? ''),
                recordedByNama: String(raw.recordedByNama ?? ''),
                updatedAt: toIsoString(raw.updatedAt),
              };
            }
            dailyAttendanceByClass.set(cid, bucket);
            emitState();
          },
          (err) => forwardError(err, `classDailyAttendance/${cid}`),
        );
        dailyAttSubs.set(cid, unsubDaily);
      }
    }

    // Cleanup removed subjects
    for (const [sid, unsub] of subjectSubs.entries()) {
      if (!subjectsMap[sid]) {
        unsub();
        subjectSubs.delete(sid);
        delete assessmentsBySubject[sid];
        delete submittedBySubject[sid];
        delete weightsBySubject[sid];
      }
    }

    // Add missing subjects
    for (const sid of subjectIds) {
      if (!subjectSubs.has(sid)) {
        const unsub = onSnapshot(
          doc(db, 'subjectData', sid),
          (snap) => {
            if (snap.exists()) {
              const d = snap.data();
              assessmentsBySubject[sid] = (d.assessments ?? {}) as Record<string, AssessmentColumn>;
              submittedBySubject[sid] = Array.isArray(d.submittedClassIds)
                ? (d.submittedClassIds as string[])
                : [];
              if (d.weights && typeof d.weights === 'object') {
                const rawW = d.weights as Record<string, unknown>;
                weightsBySubject[sid] = {
                  ...(typeof rawW.kktp === 'number'
                    ? { kktp: clampWeightNumber(rawW.kktp, 75) }
                    : {}),
                  bobotFormatif: clampWeightNumber(rawW.bobotFormatif, 30),
                  bobotSumatifLM: clampWeightNumber(rawW.bobotSumatifLM, 30),
                  bobotSumatifTengah: clampWeightNumber(rawW.bobotSumatifTengah, 0),
                  bobotSumatifAkhir: clampWeightNumber(rawW.bobotSumatifAkhir, 20),
                };
              } else {
                delete weightsBySubject[sid];
              }
            } else {
              assessmentsBySubject[sid] = {};
              submittedBySubject[sid] = [];
              delete weightsBySubject[sid];
            }
            emitState();
          },
          (err) => forwardError(err, `subjectData/${sid}`),
        );
        subjectSubs.set(sid, unsub);
      }
    }

    // Desired grade pairs
    const desiredPairs = new Set<string>();
    for (const cid of classIds) {
      for (const sid of subjectIds) {
        desiredPairs.add(`${cid}__${sid}`);
      }
    }

    for (const [pairId, unsub] of gradeSubs.entries()) {
      if (!desiredPairs.has(pairId)) {
        unsub();
        gradeSubs.delete(pairId);
        delete gradesByPair[pairId];
      }
    }

    for (const pairId of desiredPairs) {
      if (!gradeSubs.has(pairId)) {
        const unsub = onSnapshot(
          doc(db, 'classSubjectGrades', pairId),
          (snap) => {
            if (snap.exists()) {
              const d = snap.data();
              gradesByPair[pairId] = {
                classId: String(d.classId),
                subjectId: String(d.subjectId),
                records: (d.records ?? {}) as Record<string, GradeEntryStored>,
                katrolScores: (d.katrolScores ?? {}) as Record<string, number | null>,
              };
            } else {
              delete gradesByPair[pairId];
            }
            emitState();
          },
          (err) => forwardError(err, `classSubjectGrades/${pairId}`),
        );
        gradeSubs.set(pairId, unsub);
      }
    }
  };

  // Core document subscriptions
  rootSubs.push(
    onSnapshot(
      doc(db, 'school', 'config'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          configData = {
            namaSekolah: String(d.namaSekolah ?? ''),
            npsn: String(d.npsn ?? ''),
            tahunAjaran: String(d.tahunAjaran ?? ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            faseDefault: String(d.faseDefault ?? 'Fase D'),
            kepalaSekolah: String(d.kepalaSekolah ?? ''),
            nipKepalaSekolah: String(d.nipKepalaSekolah ?? ''),
            wakaKurikulum: String(d.wakaKurikulum ?? ''),
            nipWakaKurikulum: String(d.nipWakaKurikulum ?? ''),
            kota: String(d.kota ?? ''),
            tanggalRaporPts: String(d.tanggalRaporPts ?? ''),
            kopInstansi1: String(d.kopInstansi1 ?? ''),
            kopInstansi2: String(d.kopInstansi2 ?? ''),
            kopAlamat: String(d.kopAlamat ?? ''),
            kopKontak: String(d.kopKontak ?? ''),
            logoDinasDataUrl: sanitizeLogoDataUrl(d.logoDinasDataUrl),
            logoSekolahDataUrl: sanitizeLogoDataUrl(d.logoSekolahDataUrl),
          };
          emitState();
        }
      },
      (err) => forwardError(err, 'school/config'),
    ),
  );

  rootSubs.push(
    onSnapshot(
      doc(db, 'school', 'catalog'),
      (snap) => {
        catalogLoaded = true;
        if (snap.exists()) {
          const d = snap.data();
          classesMap = (d.classes ?? {}) as Record<string, Classroom>;
          subjectsMap = (d.subjects ?? {}) as Record<string, Subject>;
          subjectOrder = Array.isArray(d.subjectOrder) ? (d.subjectOrder as string[]) : [];
          syncDynamicListeners();
        }
        emitState();
      },
      (err) => forwardError(err, 'school/catalog'),
    ),
  );

  rootSubs.push(
    onSnapshot(
      doc(db, 'school', 'katrolLogs'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          katrolLogs = Array.isArray(d.items) ? (d.items as KatrolLog[]) : [];
          emitState();
        }
      },
      (err) => forwardError(err, 'school/katrolLogs'),
    ),
  );

  rootSubs.push(
    onSnapshot(
      doc(db, 'school', 'timetable'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as Record<string, unknown>;
          timetableData = {
            days: Array.isArray(d.days) ? (d.days as WeekdayName[]) : [],
            dayPeriodCounts: (d.dayPeriodCounts ?? {}) as Record<string, number>,
            startTime: String(d.startTime ?? '07:00').slice(0, 10),
            periodDurationMinutes: Number(d.periodDurationMinutes ?? 40),
            dayStartTimes:
              d.dayStartTimes && typeof d.dayStartTimes === 'object'
                ? (d.dayStartTimes as Record<string, string>)
                : undefined,
            dayPeriodDurations:
              d.dayPeriodDurations && typeof d.dayPeriodDurations === 'object'
                ? (d.dayPeriodDurations as Record<string, number>)
                : undefined,
            scheduledClassIds: Array.isArray(d.scheduledClassIds)
              ? (d.scheduledClassIds as string[])
              : undefined,
            signCity:
              typeof d.signCity === 'string' ? d.signCity.slice(0, 80) : undefined,
            signDate:
              typeof d.signDate === 'string' ? d.signDate.slice(0, 20) : undefined,
            breaks: Array.isArray(d.breaks) ? (d.breaks as TimetableBreakRule[]) : [],
            loads: Array.isArray(d.loads) ? (d.loads as TimetableSubjectLoad[]) : [],
            unavailable: Array.isArray(d.unavailable)
              ? (d.unavailable as TimetableTeacherUnavailable[])
              : [],
            slots: Array.isArray(d.slots) ? (d.slots as TimetableSlotEntry[]) : [],
            updatedBy: String(d.updatedBy ?? '').slice(0, 120),
            updatedAt: toIsoString(d.updatedAt),
          };
        } else {
          timetableData = undefined;
        }
        emitState();
      },
      (err) => forwardError(err, 'school/timetable'),
    ),
  );

  if (currentUser.role === 'kurikulum') {
    rootSubs.push(
      onSnapshot(
        doc(db, 'schoolStaff', 'directory'),
        (snap) => {
          if (snap.exists()) {
            const items = (snap.data().items ?? {}) as Record<string, StaffDirectoryEntry>;
            staffList = Object.values(items)
              .map((entry) => {
                const cleanAssignments = sanitizeTeachingAssignmentsList(
                  entry.teachingAssignments,
                );
                return {
                  id: entry.id,
                  username: entry.email.split('@')[0] || entry.id.slice(0, 12),
                  email: entry.email,
                  nama: entry.nama,
                  nip: sanitizeNip(entry.nip),
                  role: entry.role,
                  subjectIds: Array.isArray(entry.subjectIds) ? entry.subjectIds : [],
                  ...(cleanAssignments !== undefined
                    ? { teachingAssignments: cleanAssignments }
                    : {}),
                  waliClassId: entry.waliClassId ?? '',
                  isKokurikulerCoordinator: entry.isKokurikulerCoordinator === true,
                  isEkstrakurikulerCoordinator: entry.isEkstrakurikulerCoordinator === true,
                  active: Boolean(entry.active),
                  claimedUid: entry.claimedUid ?? null,
                  createdAt: entry.createdAt || new Date().toISOString(),
                };
              })
              .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
          } else {
            staffList = [];
          }
          emitState();
        },
        (err) => forwardError(err, 'schoolStaff/directory'),
      ),
    );
  }

  const syncJournalListeners = (role: RoleMode, assignedSubjectIds: string[]) => {
    const desiredKeys = new Set<string>();
    if (role === 'kurikulum' || role === 'kepala_sekolah') {
      desiredKeys.add('ALL');
    } else {
      for (const sid of assignedSubjectIds.slice(0, 50)) {
        if (sid) desiredKeys.add(`SUB:${sid}`);
      }
    }

    for (const [key, unsub] of journalSubs.entries()) {
      if (!desiredKeys.has(key)) {
        unsub();
        journalSubs.delete(key);
        journalsByBucket.delete(key);
      }
    }

    for (const key of desiredKeys) {
      if (journalSubs.has(key)) continue;
      const q =
        key === 'ALL'
          ? query(collection(db, 'teacherJournals'), limit(300))
          : query(
              collection(db, 'teacherJournals'),
              where('subjectId', '==', key.slice(4)),
              limit(150),
            );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) =>
            parseJournalDoc(d.id, d.data() as Record<string, unknown>),
          );
          journalsByBucket.set(key, items);
          emitState();
        },
        (err) => forwardError(err, 'teacherJournals'),
      );
      journalSubs.set(key, unsub);
    }
  };

  const syncModuleListeners = (role: RoleMode, assignedSubjectIds: string[]) => {
    const desiredKeys = new Set<string>();
    if (role === 'kurikulum' || role === 'kepala_sekolah') {
      desiredKeys.add('ALL');
    } else {
      for (const sid of assignedSubjectIds.slice(0, 50)) {
        if (sid) desiredKeys.add(`SUB:${sid}`);
      }
    }

    for (const [key, unsub] of moduleSubs.entries()) {
      if (!desiredKeys.has(key)) {
        unsub();
        moduleSubs.delete(key);
        modulesByBucket.delete(key);
      }
    }

    for (const key of desiredKeys) {
      if (moduleSubs.has(key)) continue;
      const q =
        key === 'ALL'
          ? query(collection(db, 'teachingModules'), limit(150))
          : query(
              collection(db, 'teachingModules'),
              where('subjectId', '==', key.slice(4)),
              limit(80),
            );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) =>
            parseTeachingModuleDoc(d.id, d.data() as Record<string, unknown>),
          );
          modulesByBucket.set(key, items);
          emitState();
        },
        (err) => forwardError(err, 'teachingModules'),
      );
      moduleSubs.set(key, unsub);
    }
  };

  const syncProtaPromesListeners = (role: RoleMode, assignedSubjectIds: string[]) => {
    const desiredKeys = new Set<string>();
    if (role === 'kurikulum' || role === 'kepala_sekolah') {
      desiredKeys.add('ALL');
    } else {
      desiredKeys.add('MINE');
      for (const sid of assignedSubjectIds.slice(0, 50)) {
        if (sid) desiredKeys.add(`SUB:${sid}`);
      }
    }

    for (const [key, unsub] of protaPromesSubs.entries()) {
      if (!desiredKeys.has(key)) {
        unsub();
        protaPromesSubs.delete(key);
        protaPromesByBucket.delete(key);
      }
    }

    for (const key of desiredKeys) {
      if (protaPromesSubs.has(key)) continue;
      const q =
        key === 'ALL'
          ? query(collection(db, 'protaPromesPlans'), limit(150))
          : key === 'MINE'
            ? query(
                collection(db, 'protaPromesPlans'),
                where('guruUid', '==', currentUser.id),
                limit(80),
              )
            : query(
                collection(db, 'protaPromesPlans'),
                where('subjectId', '==', key.slice(4)),
                limit(60),
              );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) =>
            parseProtaPromesPlanDoc(d.id, d.data() as Record<string, unknown>),
          );
          protaPromesByBucket.set(key, items);
          emitState();
        },
        (err) => forwardError(err, 'protaPromesPlans'),
      );
      protaPromesSubs.set(key, unsub);
    }
  };

  const syncCpAtpKktpListeners = (role: RoleMode, assignedSubjectIds: string[]) => {
    const desiredKeys = new Set<string>();
    if (role === 'kurikulum' || role === 'kepala_sekolah') {
      desiredKeys.add('ALL');
    } else {
      desiredKeys.add('MINE');
      for (const sid of assignedSubjectIds.slice(0, 50)) {
        if (sid) desiredKeys.add(`SUB:${sid}`);
      }
    }

    for (const [key, unsub] of cpAtpKktpSubs.entries()) {
      if (!desiredKeys.has(key)) {
        unsub();
        cpAtpKktpSubs.delete(key);
        cpAtpKktpByBucket.delete(key);
      }
    }

    for (const key of desiredKeys) {
      if (cpAtpKktpSubs.has(key)) continue;
      const q =
        key === 'ALL'
          ? query(collection(db, 'cpAtpKktpPlans'), limit(150))
          : key === 'MINE'
            ? query(
                collection(db, 'cpAtpKktpPlans'),
                where('guruUid', '==', currentUser.id),
                limit(80),
              )
            : query(
                collection(db, 'cpAtpKktpPlans'),
                where('subjectId', '==', key.slice(4)),
                limit(60),
              );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) =>
            parseCpAtpKktpPlanDoc(d.id, d.data() as Record<string, unknown>),
          );
          cpAtpKktpByBucket.set(key, items);
          emitState();
        },
        (err) => forwardError(err, 'cpAtpKktpPlans'),
      );
      cpAtpKktpSubs.set(key, unsub);
    }
  };

  const syncSupervisionListeners = (role: RoleMode, assignedSubjectIds: string[]) => {
    const desiredKeys = new Set<string>();
    if (role === 'kurikulum' || role === 'kepala_sekolah') {
      desiredKeys.add('ALL');
    } else {
      desiredKeys.add('MINE');
      for (const sid of assignedSubjectIds.slice(0, 50)) {
        if (sid) desiredKeys.add(`SUB:${sid}`);
      }
    }

    for (const [key, unsub] of supervisionSubs.entries()) {
      if (!desiredKeys.has(key)) {
        unsub();
        supervisionSubs.delete(key);
        supervisionByBucket.delete(key);
      }
    }

    for (const key of desiredKeys) {
      if (supervisionSubs.has(key)) continue;
      const q =
        key === 'ALL'
          ? query(collection(db, 'supervisionReviews'), limit(400))
          : key === 'MINE'
            ? query(
                collection(db, 'supervisionReviews'),
                where('guruUid', '==', currentUser.id),
                limit(200),
              )
            : query(
                collection(db, 'supervisionReviews'),
                where('subjectId', '==', key.slice(4)),
                limit(150),
              );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) =>
            parseSupervisionReviewDoc(d.id, d.data() as Record<string, unknown>),
          );
          supervisionByBucket.set(key, items);
          emitState();
        },
        (err) => forwardError(err, 'supervisionReviews'),
      );
      supervisionSubs.set(key, unsub);
    }
  };

  const syncSkDocumentListeners = (role: RoleMode) => {
    const desiredKeys = new Set<string>();
    const myEmail = (
      auth.currentUser?.email ??
      currentUser.email ??
      ''
    )
      .trim()
      .toLowerCase();

    if (role === 'kurikulum' || role === 'kepala_sekolah') {
      desiredKeys.add('ALL');
    } else {
      desiredKeys.add('PUBLIC');
      if (myEmail) desiredKeys.add(`EMAIL:${myEmail}`);
    }

    for (const [key, unsub] of skDocumentSubs.entries()) {
      if (!desiredKeys.has(key)) {
        unsub();
        skDocumentSubs.delete(key);
        skDocumentsByBucket.delete(key);
      }
    }

    for (const key of desiredKeys) {
      if (skDocumentSubs.has(key)) continue;
      const q =
        key === 'ALL'
          ? query(collection(db, 'skDocuments'), limit(200))
          : key === 'PUBLIC'
            ? query(
                collection(db, 'skDocuments'),
                where('audienceType', '==', 'all'),
                limit(200),
              )
            : query(
                collection(db, 'skDocuments'),
                where('targetEmails', 'array-contains', key.slice(6)),
                limit(200),
              );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) =>
            parseSkDocumentDoc(d.id, d.data() as Record<string, unknown>),
          );
          skDocumentsByBucket.set(key, items);
          emitState();
        },
        (err) => forwardError(err, 'skDocuments'),
      );
      skDocumentSubs.set(key, unsub);
    }
  };

  const parseActivityProgramDoc = (
    id: string,
    d: Record<string, unknown>,
  ): ActivityProgram => ({
    id: String(d.id ?? id),
    type: d.type === 'ekstrakurikuler' ? 'ekstrakurikuler' : 'kokurikuler',
    nama: String(d.nama ?? '').slice(0, 120),
    jadwal: String(d.jadwal ?? '').slice(0, 120),
    deskripsi: String(d.deskripsi ?? '').slice(0, 600),
    materiList: Array.isArray(d.materiList)
      ? d.materiList.filter((m): m is string => typeof m === 'string' && m.trim().length > 0).slice(0, 80)
      : [],
    teacherNames: Array.isArray(d.teacherNames)
      ? d.teacherNames.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 30)
      : [],
    teacherEmails: Array.isArray(d.teacherEmails)
      ? d.teacherEmails.filter((e): e is string => typeof e === 'string' && e.trim().length > 0).slice(0, 30)
      : [],
    studentIds: Array.isArray(d.studentIds)
      ? d.studentIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 1000)
      : [],
    tahunAjaran: String(d.tahunAjaran ?? '').slice(0, 30),
    semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
    active: d.active !== false,
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  });

  const parseActivityAttendanceDoc = (
    id: string,
    d: Record<string, unknown>,
  ): ActivityAttendanceRecord => {
    const rawRecords = (d.records && typeof d.records === 'object' ? d.records : {}) as Record<
      string,
      Record<string, unknown>
    >;
    const records: Record<string, ActivityAttendanceItem> = {};
    for (const [sid, val] of Object.entries(rawRecords)) {
      if (!val || typeof val !== 'object') continue;
      const stRaw = String(val.status ?? 'H');
      const status: ActivityAttendanceStatus =
        stRaw === 'I' || stRaw === 'S' || stRaw === 'A' ? stRaw : 'H';
      const note = typeof val.note === 'string' ? val.note.slice(0, 200) : '';
      records[sid] = note ? { status, note } : { status };
    }
    return {
      id: String(d.id ?? id),
      programId: String(d.programId ?? ''),
      programNama: String(d.programNama ?? ''),
      type: d.type === 'ekstrakurikuler' ? 'ekstrakurikuler' : 'kokurikuler',
      tanggal: String(d.tanggal ?? ''),
      records,
      presentCount: Number(d.presentCount ?? 0),
      izinCount: Number(d.izinCount ?? 0),
      sakitCount: Number(d.sakitCount ?? 0),
      alpaCount: Number(d.alpaCount ?? 0),
      recordedByUid: String(d.recordedByUid ?? ''),
      recordedByNama: String(d.recordedByNama ?? ''),
      updatedAt: toIsoString(d.updatedAt),
    };
  };

  const parseActivityJournalDoc = (
    id: string,
    d: Record<string, unknown>,
  ): ActivityJournalEntry => ({
    id: String(d.id ?? id),
    programId: String(d.programId ?? ''),
    programNama: String(d.programNama ?? ''),
    type: d.type === 'ekstrakurikuler' ? 'ekstrakurikuler' : 'kokurikuler',
    tanggal: String(d.tanggal ?? ''),
    pertemuanKe: Number(d.pertemuanKe ?? 1),
    materi: String(d.materi ?? ''),
    uraianKegiatan: String(d.uraianKegiatan ?? ''),
    tindakLanjut: String(d.tindakLanjut ?? ''),
    teacherNames: Array.isArray(d.teacherNames)
      ? d.teacherNames.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 30)
      : [],
    presentCount: Number(d.presentCount ?? 0),
    izinCount: Number(d.izinCount ?? 0),
    sakitCount: Number(d.sakitCount ?? 0),
    alpaCount: Number(d.alpaCount ?? 0),
    fotoDataUrl: typeof d.fotoDataUrl === 'string' ? d.fotoDataUrl : '',
    createdByUid: String(d.createdByUid ?? ''),
    createdByNama: String(d.createdByNama ?? ''),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  });

  const syncActivityListeners = (
    role: RoleMode,
    isKoku: boolean,
    isEkstra: boolean,
  ) => {
    const canAll = role === 'kurikulum' || role === 'kepala_sekolah';
    const desiredKeys = new Set<string>();
    if (canAll) {
      desiredKeys.add('ALL');
    } else {
      if (isKoku) desiredKeys.add('TYPE:kokurikuler');
      if (isEkstra) desiredKeys.add('TYPE:ekstrakurikuler');
    }

    const syncBucket = <T,>(
      subs: Map<string, Unsubscribe>,
      bucket: Map<string, T[]>,
      colName: string,
      parser: (id: string, d: Record<string, unknown>) => T,
      maxLimit: number,
    ) => {
      for (const [k, unsub] of subs.entries()) {
        if (!desiredKeys.has(k)) {
          unsub();
          subs.delete(k);
          bucket.delete(k);
        }
      }
      for (const key of desiredKeys) {
        if (subs.has(key)) continue;
        const q =
          key === 'ALL'
            ? query(collection(db, colName), limit(maxLimit))
            : query(
                collection(db, colName),
                where('type', '==', key.slice(5)),
                limit(maxLimit),
              );
        const unsub = onSnapshot(
          q,
          (snap) => {
            bucket.set(
              key,
              snap.docs.map((d) => parser(d.id, d.data() as Record<string, unknown>)),
            );
            emitState();
          },
          (err) => forwardError(err, colName),
        );
        subs.set(key, unsub);
      }
    };

    syncBucket(
      activityProgramSubs,
      activityProgramsByBucket,
      'activityPrograms',
      parseActivityProgramDoc,
      100,
    );
    syncBucket(
      activityAttendanceSubs,
      activityAttendancesByBucket,
      'activityAttendances',
      parseActivityAttendanceDoc,
      400,
    );
    syncBucket(
      activityJournalSubs,
      activityJournalsByBucket,
      'activityJournals',
      parseActivityJournalDoc,
      400,
    );
  };

  syncJournalListeners(currentUser.role, currentUser.subjectIds ?? []);
  syncModuleListeners(currentUser.role, currentUser.subjectIds ?? []);
  syncProtaPromesListeners(currentUser.role, currentUser.subjectIds ?? []);
  syncCpAtpKktpListeners(currentUser.role, currentUser.subjectIds ?? []);
  syncSupervisionListeners(currentUser.role, currentUser.subjectIds ?? []);
  syncSkDocumentListeners(currentUser.role);
  syncActivityListeners(
    currentUser.role,
    currentUser.isKokurikulerCoordinator === true,
    currentUser.isEkstrakurikulerCoordinator === true,
  );

  // Real-time permission revocation/update listener for invited staff
  if (inviteId) {
    rootSubs.push(
      onSnapshot(
        doc(db, 'staffAccess', inviteId),
        (snap) => {
          if (!snap.exists()) {
            onRevoked('Akses akun Anda telah dihapus oleh Urusan Kurikulum.');
            return;
          }
          const inv = snap.data() as StaffInviteDoc;
          if (!inv.active) {
            onRevoked('Akun Anda telah dinonaktifkan oleh Urusan Kurikulum.');
            return;
          }
          const nextRole: RoleMode =
            inv.role === 'kurikulum'
              ? 'kurikulum'
              : inv.role === 'kepala_sekolah'
                ? 'kepala_sekolah'
                : 'guru';
          const nextSubjects = Array.isArray(inv.subjectIds) ? inv.subjectIds : [];
          const nextAssignments = sanitizeTeachingAssignmentsList(inv.teachingAssignments);
          const nextWaliClassId = inv.waliClassId ?? '';
          const attendanceScopeChanged =
            nextRole !== activeRole || nextWaliClassId !== activeWaliClassId;
          activeRole = nextRole;
          activeWaliClassId = nextWaliClassId;
          if (attendanceScopeChanged && catalogLoaded) {
            syncDynamicListeners();
          }
          const nextIsKoku = inv.isKokurikulerCoordinator === true;
          const nextIsEkstra = inv.isEkstrakurikulerCoordinator === true;
          syncJournalListeners(nextRole, nextSubjects);
          syncModuleListeners(nextRole, nextSubjects);
          syncProtaPromesListeners(nextRole, nextSubjects);
          syncCpAtpKktpListeners(nextRole, nextSubjects);
          syncSupervisionListeners(nextRole, nextSubjects);
          syncActivityListeners(nextRole, nextIsKoku, nextIsEkstra);
          onUserChange({
            ...currentUser,
            nama: inv.nama,
            nip: sanitizeNip(inv.nip),
            role: nextRole,
            subjectIds: nextSubjects,
            ...(nextAssignments !== undefined
              ? { teachingAssignments: nextAssignments }
              : { teachingAssignments: undefined }),
            waliClassId: nextWaliClassId,
            isKokurikulerCoordinator: nextIsKoku,
            isEkstrakurikulerCoordinator: nextIsEkstra,
            active: inv.active,
          });
        },
        (err) => {
          if (isPermissionDeniedError(err)) {
            onRevoked('Akses akun Anda telah dicabut oleh Urusan Kurikulum.');
            return;
          }
          forwardError(err, `staffAccess/${inviteId}`);
        },
      ),
    );
  }

  return () => {
    disposed = true;
    rootSubs.forEach((u) => u());
    classSubs.forEach((list) => list.forEach((u) => u()));
    dailyAttSubs.forEach((u) => u());
    subjectSubs.forEach((u) => u());
    gradeSubs.forEach((u) => u());
    journalSubs.forEach((u) => u());
    moduleSubs.forEach((u) => u());
    protaPromesSubs.forEach((u) => u());
    cpAtpKktpSubs.forEach((u) => u());
    supervisionSubs.forEach((u) => u());
    skDocumentSubs.forEach((u) => u());
    activityProgramSubs.forEach((u) => u());
    activityAttendanceSubs.forEach((u) => u());
    activityJournalSubs.forEach((u) => u());
  };
}

// =============================================================================
// Firestore Mutations
// =============================================================================

export async function updateSchoolConfigDoc(
  cfg: SchoolConfig,
  currentDb?: DatabaseState,
): Promise<void> {
  const path = 'school/config';
  const cleanCfg = sanitizeConfig(cfg);
  const ts = serverTimestamp();

  if (currentDb) {
    const prevKey = normalizeNameKey(currentDb.config.wakaKurikulum);
    const nextKey = normalizeNameKey(cleanCfg.wakaKurikulum);
    const nextNip = sanitizeNip(cleanCfg.nipWakaKurikulum);
    const prevNip = sanitizeNip(currentDb.config.nipWakaKurikulum);

    if (prevKey && (prevKey !== nextKey || prevNip !== nextNip || nextKey)) {
      let catalogChanged = false;
      const classesMap: Record<string, Classroom> = {};
      for (const c of currentDb.classes) {
        const key = normalizeNameKey(c.waliKelas);
        if (
          (key === prevKey || (nextKey && key === nextKey)) &&
          (c.waliKelas !== cleanCfg.wakaKurikulum || sanitizeNip(c.nipWaliKelas) !== nextNip)
        ) {
          classesMap[c.id] = sanitizeClass({
            ...c,
            waliKelas: cleanCfg.wakaKurikulum || c.waliKelas,
            nipWaliKelas: nextNip,
          });
          catalogChanged = true;
        } else {
          classesMap[c.id] = sanitizeClass(c);
        }
      }

      const subjectsMap: Record<string, Subject> = {};
      for (const s of currentDb.subjects) {
        const key = normalizeNameKey(s.guruPengampu);
        if (
          (key === prevKey || (nextKey && key === nextKey)) &&
          (s.guruPengampu !== cleanCfg.wakaKurikulum || sanitizeNip(s.nipGuru) !== nextNip)
        ) {
          subjectsMap[s.id] = sanitizeSubject({
            ...s,
            guruPengampu: cleanCfg.wakaKurikulum || s.guruPengampu,
            nipGuru: nextNip,
          });
          catalogChanged = true;
        } else {
          subjectsMap[s.id] = sanitizeSubject(s);
        }
      }

      if (catalogChanged) {
        const batch = writeBatch(db);
        batch.update(doc(db, 'school', 'config'), {
          ...cleanCfg,
          updatedAt: ts,
        });
        batch.update(doc(db, 'school', 'catalog'), {
          classes: classesMap,
          subjects: subjectsMap,
          updatedAt: ts,
        });
        try {
          await batch.commit();
          return;
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    }
  }

  try {
    await updateDoc(doc(db, 'school', 'config'), {
      ...cleanCfg,
      updatedAt: ts,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function addClassDoc(
  cls: Omit<Classroom, 'id'>,
  currentDb: DatabaseState,
): Promise<void> {
  const item = sanitizeClass({ ...cls, id: makeId('cls') });
  const tempState: DatabaseState = {
    ...currentDb,
    classes: sortClasses([...currentDb.classes, item]),
    assessments: [...currentDb.assessments],
  };
  fillMissingAssessmentsForPairs(tempState, makeId, { classId: item.id });
  const newAssessments = tempState.assessments.filter(
    (a) => a.classId === item.id && !currentDb.assessments.some((orig) => orig.id === a.id),
  );

  const classesMap: Record<string, Classroom> = {};
  for (const c of currentDb.classes) classesMap[c.id] = sanitizeClass(c);
  classesMap[item.id] = item;

  const subjectsMap: Record<string, Subject> = {};
  for (const s of currentDb.subjects) subjectsMap[s.id] = sanitizeSubject(s);

  const batch = writeBatch(db);
  const ts = serverTimestamp();

  batch.update(doc(db, 'school', 'catalog'), {
    classes: classesMap,
    subjects: subjectsMap,
    subjectOrder: currentDb.subjects.map((s) => s.id),
    updatedAt: ts,
  });

  batch.set(doc(db, 'classStudents', item.id), {
    classId: item.id,
    students: {},
    updatedAt: ts,
  });

  batch.set(doc(db, 'classPtsMeta', item.id), {
    classId: item.id,
    records: {},
    updatedAt: ts,
  });

  for (const sub of currentDb.subjects) {
    const addedForSub = newAssessments.filter((a) => a.subjectId === sub.id);
    if (addedForSub.length === 0) continue;
    const map: Record<string, AssessmentColumn> = {};
    for (const a of currentDb.assessments) {
      if (a.subjectId === sub.id) map[a.id] = sanitizeAssessment(a);
    }
    for (const a of addedForSub) map[a.id] = sanitizeAssessment(a);
    batch.update(doc(db, 'subjectData', sub.id), {
      assessments: map,
      updatedAt: ts,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classes/${item.id}`);
  }
}

export async function updateClassDoc(
  id: string,
  cls: Partial<Classroom>,
  currentDb: DatabaseState,
): Promise<void> {
  const existing = currentDb.classes.find((c) => c.id === id);
  if (!existing) throw new Error('Kelas tidak ditemukan.');

  const classesMap: Record<string, Classroom> = {};
  for (const c of currentDb.classes) {
    classesMap[c.id] = c.id === id ? sanitizeClass({ ...c, ...cls, id }) : sanitizeClass(c);
  }
  try {
    await updateDoc(doc(db, 'school', 'catalog'), {
      classes: classesMap,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `school/catalog`);
  }
}

export async function deleteClassDoc(
  id: string,
  currentDb: DatabaseState,
): Promise<void> {
  const classesMap: Record<string, Classroom> = {};
  for (const c of currentDb.classes) {
    if (c.id !== id) classesMap[c.id] = sanitizeClass(c);
  }

  const ops: BatchWriteOp[] = [];
  const ts = serverTimestamp();

  ops.push({
    type: 'set',
    ref: doc(db, 'school', 'catalog'),
    data: {
      classes: classesMap,
      subjects: Object.fromEntries(currentDb.subjects.map((s) => [s.id, sanitizeSubject(s)])),
      subjectOrder: currentDb.subjects.map((s) => s.id),
      updatedAt: ts,
    },
  });
  ops.push({ type: 'delete', ref: doc(db, 'classStudents', id) });
  ops.push({ type: 'delete', ref: doc(db, 'classPtsMeta', id) });

  for (const sub of currentDb.subjects) {
    const remainingAs: Record<string, AssessmentColumn> = {};
    for (const a of currentDb.assessments) {
      if (a.subjectId === sub.id && a.classId !== id) {
        remainingAs[a.id] = sanitizeAssessment(a);
      }
    }
    const nextSubmitted = sub.submittedClassIds.filter((cid) => cid !== id);
    ops.push({
      type: 'set',
      ref: doc(db, 'subjectData', sub.id),
      data: {
        subjectId: sub.id,
        assessments: remainingAs,
        submittedClassIds: nextSubmitted,
        updatedAt: ts,
      },
    });
    if (currentDb.grades.some((g) => g.classId === id && g.subjectId === sub.id)) {
      ops.push({ type: 'delete', ref: doc(db, 'classSubjectGrades', `${id}__${sub.id}`) });
    }
  }

  await commitChunkedOperations(ops, `classes/${id}`);
}

export async function addStudentDoc(
  stu: Omit<Student, 'id'>,
  currentDb: DatabaseState,
): Promise<void> {
  const item = sanitizeStudent({ ...stu, id: makeId('stu') });
  const classRoster: Record<string, Student> = {};
  for (const s of currentDb.students) {
    if (s.classId === item.classId) classRoster[s.id] = sanitizeStudent(s);
  }
  classRoster[item.id] = item;

  try {
    await setDoc(doc(db, 'classStudents', item.classId), {
      classId: item.classId,
      students: classRoster,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classStudents/${item.classId}`);
  }
}

export async function bulkAddStudentsDoc(
  payload: {
    classId?: string;
    autoCreateClasses: boolean;
    skipDuplicates: boolean;
    rows: Array<{
      noAbsen?: number;
      nis?: string;
      nisn?: string;
      nama: string;
      jenisKelamin?: 'L' | 'P';
      className?: string;
    }>;
  },
  currentDb: DatabaseState,
): Promise<{
  createdCount: number;
  skippedCount: number;
  createdClassesCount: number;
}> {
  const workingClasses = [...currentDb.classes];
  const workingStudents = [...currentDb.students];
  let createdCount = 0;
  let skippedCount = 0;
  let createdClassesCount = 0;
  const newClassIds: string[] = [];

  const findOrCreateClassId = (rawClassName?: string): string | null => {
    const trimmed = String(rawClassName ?? '').trim();
    if (!trimmed) return payload.classId || null;
    const normalized = trimmed.replace(/^kelas\s+/i, '').trim().toLowerCase();
    const existing = workingClasses.find(
      (c) => c.nama.trim().toLowerCase() === normalized,
    );
    if (existing) return existing.id;
    if (!payload.autoCreateClasses) return payload.classId || null;

    const cleanName = trimmed.replace(/^kelas\s+/i, '').trim().slice(0, 40);
    const tingkatGuess = cleanName.split(/[-\s]/)[0] || 'VII';
    const newCls = sanitizeClass({
      id: makeId('cls'),
      nama: cleanName,
      tingkat: tingkatGuess.slice(0, 20),
      fase: currentDb.config.faseDefault,
      waliKelas: '-',
      nipWaliKelas: '',
    });
    workingClasses.push(newCls);
    newClassIds.push(newCls.id);
    createdClassesCount += 1;
    return newCls.id;
  };

  const touchedClassIds = new Set<string>();
  for (const r of payload.rows) {
    const cleanName = String(r.nama ?? '').trim().slice(0, 120);
    if (!cleanName) continue;
    const targetClassId = findOrCreateClassId(r.className);
    if (!targetClassId) {
      skippedCount += 1;
      continue;
    }
    const cleanNis = String(r.nis ?? '').trim().slice(0, 30);
    const cleanNisn = String(r.nisn ?? '').trim().slice(0, 30);
    if (payload.skipDuplicates) {
      const isDup = workingStudents.some((ex) => {
        if (cleanNisn && ex.nisn && ex.nisn === cleanNisn) return true;
        if (cleanNis && ex.nis && ex.nis === cleanNis && ex.classId === targetClassId) return true;
        return ex.classId === targetClassId && ex.nama.trim().toLowerCase() === cleanName.toLowerCase();
      });
      if (isDup) {
        skippedCount += 1;
        continue;
      }
    }
    const stu = sanitizeStudent({
      id: makeId('stu'),
      noAbsen: normalizeNoAbsen(r.noAbsen),
      nis: cleanNis,
      nisn: cleanNisn,
      nama: cleanName,
      jenisKelamin: r.jenisKelamin === 'P' ? 'P' : 'L',
      classId: targetClassId,
    });
    workingStudents.push(stu);
    touchedClassIds.add(targetClassId);
    createdCount += 1;
  }

  const ops: BatchWriteOp[] = [];
  const ts = serverTimestamp();

  if (createdClassesCount > 0) {
    const tempState: DatabaseState = {
      ...currentDb,
      classes: sortClasses(workingClasses),
      assessments: [...currentDb.assessments],
    };
    fillMissingAssessmentsForPairs(tempState, makeId);

    ops.push({
      type: 'set',
      ref: doc(db, 'school', 'catalog'),
      data: {
        classes: Object.fromEntries(workingClasses.map((c) => [c.id, sanitizeClass(c)])),
        subjects: Object.fromEntries(currentDb.subjects.map((s) => [s.id, sanitizeSubject(s)])),
        subjectOrder: currentDb.subjects.map((s) => s.id),
        updatedAt: ts,
      },
    });
    for (const cid of newClassIds) {
      ops.push({
        type: 'set',
        ref: doc(db, 'classPtsMeta', cid),
        data: { classId: cid, records: {}, updatedAt: ts },
      });
    }
    for (const sub of currentDb.subjects) {
      const asMap: Record<string, AssessmentColumn> = {};
      for (const a of tempState.assessments) {
        if (a.subjectId === sub.id) asMap[a.id] = sanitizeAssessment(a);
      }
      ops.push({
        type: 'set',
        ref: doc(db, 'subjectData', sub.id),
        data: {
          subjectId: sub.id,
          assessments: asMap,
          submittedClassIds: sub.submittedClassIds,
          updatedAt: ts,
        },
      });
    }
  }

  for (const cid of touchedClassIds) {
    const roster: Record<string, Student> = {};
    for (const s of workingStudents) {
      if (s.classId === cid) roster[s.id] = sanitizeStudent(s);
    }
    ops.push({
      type: 'set',
      ref: doc(db, 'classStudents', cid),
      data: { classId: cid, students: roster, updatedAt: ts },
    });
  }

  if (ops.length > 0) {
    await commitChunkedOperations(ops, 'classStudents/bulk');
  }

  return { createdCount, skippedCount, createdClassesCount };
}

export async function updateStudentDoc(
  id: string,
  stu: Partial<Student>,
  currentDb: DatabaseState,
): Promise<void> {
  const existing = currentDb.students.find((s) => s.id === id);
  if (!existing) throw new Error('Siswa tidak ditemukan.');
  const updated = sanitizeStudent({ ...existing, ...stu, id });

  const ops: BatchWriteOp[] = [];
  const ts = serverTimestamp();

  if (existing.classId !== updated.classId) {
    const oldRoster: Record<string, Student> = {};
    for (const s of currentDb.students) {
      if (s.classId === existing.classId && s.id !== id) oldRoster[s.id] = sanitizeStudent(s);
    }
    ops.push({
      type: 'set',
      ref: doc(db, 'classStudents', existing.classId),
      data: { classId: existing.classId, students: oldRoster, updatedAt: ts },
    });
  }

  const targetRoster: Record<string, Student> = {};
  for (const s of currentDb.students) {
    if (s.classId === updated.classId) targetRoster[s.id] = sanitizeStudent(s);
  }
  targetRoster[id] = updated;
  ops.push({
    type: 'set',
    ref: doc(db, 'classStudents', updated.classId),
    data: { classId: updated.classId, students: targetRoster, updatedAt: ts },
  });

  await commitChunkedOperations(ops, `classStudents/${updated.classId}`);
}

export async function deleteStudentDoc(
  id: string,
  currentDb: DatabaseState,
): Promise<void> {
  const target = currentDb.students.find((s) => s.id === id);
  if (!target) return;

  const roster: Record<string, Student> = {};
  for (const s of currentDb.students) {
    if (s.classId === target.classId && s.id !== id) roster[s.id] = sanitizeStudent(s);
  }

  try {
    await updateDoc(doc(db, 'classStudents', target.classId), {
      students: roster,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `classStudents/${target.classId}`);
  }
}

export async function reorderClassStudentsDoc(
  classId: string,
  orderedStudentIds: string[],
  currentDb: DatabaseState,
): Promise<void> {
  const classStudents = currentDb.students.filter((s) => s.classId === classId);
  if (classStudents.length === 0) return;

  const byId = new Map(classStudents.map((s) => [s.id, s]));
  const ordered: Student[] = [];
  const seen = new Set<string>();
  for (const sid of orderedStudentIds) {
    const stu = byId.get(sid);
    if (stu && !seen.has(sid)) {
      ordered.push(stu);
      seen.add(sid);
    }
  }
  for (const stu of sortStudentsByAbsen(classStudents)) {
    if (!seen.has(stu.id)) {
      ordered.push(stu);
      seen.add(stu.id);
    }
  }

  const roster: Record<string, Student> = {};
  ordered.forEach((stu, idx) => {
    roster[stu.id] = sanitizeStudent({
      ...stu,
      noAbsen: idx + 1,
    });
  });

  try {
    await setDoc(doc(db, 'classStudents', classId), {
      classId,
      students: roster,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classStudents/${classId}`);
  }
}

export async function resetClassAbsenAlphabeticalDoc(
  classId: string,
  currentDb: DatabaseState,
): Promise<void> {
  const classStudents = currentDb.students.filter((s) => s.classId === classId);
  if (classStudents.length === 0) return;

  const sorted = [...classStudents].sort((a, b) => {
    const nameCmp = a.nama.trim().localeCompare(b.nama.trim(), 'id', {
      sensitivity: 'base',
      numeric: true,
    });
    if (nameCmp !== 0) return nameCmp;
    const nisCmp = a.nis.trim().localeCompare(b.nis.trim(), 'id', { numeric: true });
    if (nisCmp !== 0) return nisCmp;
    return a.id.localeCompare(b.id);
  });

  const roster: Record<string, Student> = {};
  sorted.forEach((stu, idx) => {
    roster[stu.id] = sanitizeStudent({
      ...stu,
      noAbsen: idx + 1,
    });
  });

  try {
    await setDoc(doc(db, 'classStudents', classId), {
      classId,
      students: roster,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classStudents/${classId}`);
  }
}

export async function addSubjectDoc(
  sub: Omit<Subject, 'id' | 'submittedClassIds'>,
  currentDb: DatabaseState,
): Promise<void> {
  const item = sanitizeSubject({ ...sub, id: makeId('sub'), submittedClassIds: [] });
  const tempState: DatabaseState = {
    ...currentDb,
    subjects: [...currentDb.subjects, item],
    assessments: [...currentDb.assessments],
  };
  fillMissingAssessmentsForPairs(tempState, makeId, { subjectId: item.id });
  const createdAs: Record<string, AssessmentColumn> = {};
  for (const a of tempState.assessments) {
    if (a.subjectId === item.id) createdAs[a.id] = sanitizeAssessment(a);
  }

  const subjectsMap: Record<string, Subject> = {};
  for (const s of currentDb.subjects) subjectsMap[s.id] = sanitizeSubject(s);
  subjectsMap[item.id] = item;

  const batch = writeBatch(db);
  const ts = serverTimestamp();

  batch.update(doc(db, 'school', 'catalog'), {
    subjects: subjectsMap,
    subjectOrder: [...currentDb.subjects.map((s) => s.id), item.id],
    updatedAt: ts,
  });

  batch.set(doc(db, 'subjectData', item.id), {
    subjectId: item.id,
    assessments: createdAs,
    submittedClassIds: [],
    weights: buildSubjectWeights(item),
    updatedAt: ts,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjectData/${item.id}`);
  }
}

export async function updateSubjectDoc(
  id: string,
  sub: Partial<Subject>,
  currentDb: DatabaseState,
): Promise<void> {
  const subjectsMap: Record<string, Subject> = {};
  let updatedTarget: Subject | null = null;
  for (const s of currentDb.subjects) {
    if (s.id === id) {
      updatedTarget = sanitizeSubject({ ...s, ...sub, id });
      subjectsMap[s.id] = updatedTarget;
    } else {
      subjectsMap[s.id] = sanitizeSubject(s);
    }
  }
  const batch = writeBatch(db);
  const ts = serverTimestamp();
  batch.update(doc(db, 'school', 'catalog'), {
    subjects: subjectsMap,
    updatedAt: ts,
  });
  if (updatedTarget) {
    const asMap: Record<string, AssessmentColumn> = {};
    for (const a of currentDb.assessments) {
      if (a.subjectId === id) asMap[a.id] = sanitizeAssessment(a);
    }
    const existingSub = currentDb.subjects.find((s) => s.id === id);
    batch.set(doc(db, 'subjectData', id), {
      subjectId: id,
      assessments: asMap,
      submittedClassIds: existingSub?.submittedClassIds ?? [],
      weights: buildSubjectWeights(updatedTarget),
      updatedAt: ts,
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'school/catalog');
  }
}

export async function deleteSubjectDoc(
  id: string,
  currentDb: DatabaseState,
): Promise<void> {
  const subjectsMap: Record<string, Subject> = {};
  const nextOrder: string[] = [];
  for (const s of currentDb.subjects) {
    if (s.id !== id) {
      subjectsMap[s.id] = sanitizeSubject(s);
      nextOrder.push(s.id);
    }
  }
  const ops: BatchWriteOp[] = [
    {
      type: 'set',
      ref: doc(db, 'school', 'catalog'),
      data: {
        classes: Object.fromEntries(currentDb.classes.map((c) => [c.id, sanitizeClass(c)])),
        subjects: subjectsMap,
        subjectOrder: nextOrder,
        updatedAt: serverTimestamp(),
      },
    },
    { type: 'delete', ref: doc(db, 'subjectData', id) },
  ];
  for (const cls of currentDb.classes) {
    if (currentDb.grades.some((g) => g.classId === cls.id && g.subjectId === id)) {
      ops.push({ type: 'delete', ref: doc(db, 'classSubjectGrades', `${cls.id}__${id}`) });
    }
  }
  await commitChunkedOperations(ops, `subjectData/${id}`);
}

export async function reorderSubjectsDoc(
  orderedIds: string[],
  currentDb: DatabaseState,
): Promise<void> {
  const existingIds = new Set(currentDb.subjects.map((s) => s.id));
  const cleanOrder = orderedIds.filter((id) => existingIds.has(id));
  for (const s of currentDb.subjects) {
    if (!cleanOrder.includes(s.id)) cleanOrder.push(s.id);
  }
  try {
    await updateDoc(doc(db, 'school', 'catalog'), {
      subjectOrder: cleanOrder,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'school/catalog');
  }
}

export async function addAssessmentDoc(
  payload: Omit<AssessmentColumn, 'id'> & { applyToAllClasses?: boolean },
  currentDb: DatabaseState,
): Promise<void> {
  const targetClassIds = payload.applyToAllClasses
    ? currentDb.classes.map((c) => c.id)
    : [payload.classId];

  const existingAs = currentDb.assessments.filter((a) => a.subjectId === payload.subjectId);
  const nextMap: Record<string, AssessmentColumn> = {};
  for (const a of existingAs) nextMap[a.id] = sanitizeAssessment(a);

  const cleanNama = payload.nama.trim().slice(0, 60);
  for (const cid of targetClassIds) {
    const dup =
      payload.applyToAllClasses &&
      existingAs.some(
        (a) =>
          a.classId === cid &&
          a.jenis === payload.jenis &&
          a.nama.trim().toLowerCase() === cleanNama.toLowerCase(),
      );
    if (dup) continue;
    const item = sanitizeAssessment({
      id: makeId('as'),
      subjectId: payload.subjectId,
      classId: cid,
      jenis: payload.jenis,
      nama: cleanNama,
      deskripsiTp: payload.deskripsiTp || cleanNama,
      tanggal: payload.tanggal || new Date().toISOString().slice(0, 10),
    });
    nextMap[item.id] = item;
  }

  const ref = doc(db, 'subjectData', payload.subjectId);
  const sub = currentDb.subjects.find((s) => s.id === payload.subjectId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        subjectId: payload.subjectId,
        assessments: nextMap,
        submittedClassIds: sub?.submittedClassIds ?? [],
        ...(sub ? { weights: buildSubjectWeights(sub) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        assessments: nextMap,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjectData/${payload.subjectId}`);
  }
}

export async function applyAssessmentTemplateDoc(
  payload: { classId?: string; subjectId?: string; applyAllEmpty?: boolean },
  currentDb: DatabaseState,
): Promise<void> {
  const clone: DatabaseState = {
    ...currentDb,
    assessments: [...currentDb.assessments],
  };
  const createdCount = fillMissingAssessmentsForPairs(
    clone,
    makeId,
    payload.applyAllEmpty ? undefined : { classId: payload.classId, subjectId: payload.subjectId },
  );
  if (createdCount === 0) return;

  const affectedSubjectIds = new Set<string>();
  for (const a of clone.assessments) {
    if (!currentDb.assessments.some((orig) => orig.id === a.id)) {
      affectedSubjectIds.add(a.subjectId);
    }
  }

  const ts = serverTimestamp();
  const batch = writeBatch(db);
  for (const sid of affectedSubjectIds) {
    const sub = currentDb.subjects.find((s) => s.id === sid);
    const asMap: Record<string, AssessmentColumn> = {};
    for (const a of clone.assessments) {
      if (a.subjectId === sid) asMap[a.id] = sanitizeAssessment(a);
    }
    const ref = doc(db, 'subjectData', sid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      batch.update(ref, {
        assessments: asMap,
        updatedAt: ts,
      });
    } else {
      batch.set(ref, {
        subjectId: sid,
        assessments: asMap,
        submittedClassIds: sub?.submittedClassIds ?? [],
        ...(sub ? { weights: buildSubjectWeights(sub) } : {}),
        updatedAt: ts,
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'subjectData/apply-template');
  }
}

export async function updateAssessmentDoc(
  id: string,
  payload: Partial<AssessmentColumn>,
  currentDb: DatabaseState,
): Promise<void> {
  const target = currentDb.assessments.find((a) => a.id === id);
  if (!target) throw new Error('Komponen penilaian tidak ditemukan.');

  const nextMap: Record<string, AssessmentColumn> = {};
  for (const a of currentDb.assessments) {
    if (a.subjectId === target.subjectId) {
      nextMap[a.id] = a.id === id ? sanitizeAssessment({ ...a, ...payload, id }) : sanitizeAssessment(a);
    }
  }

  try {
    await updateDoc(doc(db, 'subjectData', target.subjectId), {
      assessments: nextMap,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subjectData/${target.subjectId}`);
  }
}

export async function deleteAssessmentDoc(
  id: string,
  currentDb: DatabaseState,
): Promise<void> {
  const target = currentDb.assessments.find((a) => a.id === id);
  if (!target) return;

  const nextMap: Record<string, AssessmentColumn> = {};
  for (const a of currentDb.assessments) {
    if (a.subjectId === target.subjectId && a.id !== id) {
      nextMap[a.id] = sanitizeAssessment(a);
    }
  }

  try {
    await updateDoc(doc(db, 'subjectData', target.subjectId), {
      assessments: nextMap,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subjectData/${target.subjectId}`);
  }
}

export async function toggleSubmitSubjectDoc(
  subjectId: string,
  classId: string,
  submitted: boolean,
  currentDb: DatabaseState,
): Promise<void> {
  const sub = currentDb.subjects.find((s) => s.id === subjectId);
  if (!sub) throw new Error('Mata pelajaran tidak ditemukan.');
  const nextSet = new Set(sub.submittedClassIds);
  if (submitted) nextSet.add(classId);
  else nextSet.delete(classId);
  const nextSubmitted = Array.from(nextSet).slice(0, 60);

  const ref = doc(db, 'subjectData', subjectId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const asMap: Record<string, AssessmentColumn> = {};
      for (const a of currentDb.assessments) {
        if (a.subjectId === subjectId) asMap[a.id] = sanitizeAssessment(a);
      }
      await setDoc(ref, {
        subjectId,
        assessments: asMap,
        submittedClassIds: nextSubmitted,
        weights: buildSubjectWeights(sub),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        submittedClassIds: nextSubmitted,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjectData/${subjectId}`);
  }
}

export async function updateSubjectWeightsDoc(
  subjectId: string,
  weights: {
    kktp?: number;
    bobotFormatif: number;
    bobotSumatifLM: number;
    bobotSumatifTengah: number;
    bobotSumatifAkhir: number;
  },
  currentDb?: DatabaseState,
): Promise<void> {
  const existingSub = currentDb?.subjects.find((s) => s.id === subjectId);
  const resolvedKktp =
    typeof weights.kktp === 'number' && Number.isFinite(weights.kktp)
      ? Math.round(clampWeightNumber(weights.kktp, 75))
      : existingSub
        ? Math.round(clampWeightNumber(existingSub.kktp, 75))
        : undefined;
  const cleanWeights: SubjectWeightsStored = {
    ...(resolvedKktp !== undefined ? { kktp: resolvedKktp } : {}),
    bobotFormatif: clampWeightNumber(weights.bobotFormatif, 0),
    bobotSumatifLM: clampWeightNumber(weights.bobotSumatifLM, 0),
    bobotSumatifTengah: clampWeightNumber(weights.bobotSumatifTengah, 0),
    bobotSumatifAkhir: clampWeightNumber(weights.bobotSumatifAkhir, 0),
  };
  const ref = doc(db, 'subjectData', subjectId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const asMap: Record<string, AssessmentColumn> = {};
      for (const a of currentDb?.assessments ?? []) {
        if (a.subjectId === subjectId) asMap[a.id] = sanitizeAssessment(a);
      }
      await setDoc(ref, {
        subjectId,
        assessments: asMap,
        submittedClassIds: existingSub?.submittedClassIds ?? [],
        weights: cleanWeights,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        weights: cleanWeights,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjectData/${subjectId}`);
  }
}

export async function saveGradesBatchDoc(
  classId: string,
  subjectId: string,
  records: Array<{
    studentId: string;
    scores: Record<string, number | null>;
    catatanGuru?: string;
  }>,
  currentDb: DatabaseState,
): Promise<void> {
  const pairId = `${classId}__${subjectId}`;
  const path = `classSubjectGrades/${pairId}`;
  const ref = doc(db, 'classSubjectGrades', pairId);

  const nowIso = new Date().toISOString();
  const nextRecords: Record<string, GradeEntryStored> = {};

  for (const g of currentDb.grades) {
    if (g.classId === classId && g.subjectId === subjectId) {
      nextRecords[g.studentId] = {
        scores: sanitizeScoresMap(g.scores),
        catatanGuru: String(g.catatanGuru ?? '').slice(0, 300),
        updatedAt: g.updatedAt || nowIso,
      };
    }
  }

  for (const rec of records) {
    const prev = nextRecords[rec.studentId];
    nextRecords[rec.studentId] = {
      scores: {
        ...(prev?.scores ?? {}),
        ...sanitizeScoresMap(rec.scores),
      },
      catatanGuru:
        rec.catatanGuru !== undefined
          ? String(rec.catatanGuru).slice(0, 300)
          : prev?.catatanGuru ?? '',
      updatedAt: nowIso,
    };
  }

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        classId,
        subjectId,
        records: nextRecords,
        katrolScores: {},
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        records: nextRecords,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function applyKatrolDoc(
  payload: {
    classId: string;
    subjectId: string;
    metode: KatrolMethod;
    params: KatrolParams;
    updates: Array<{ studentId: string; katrolScore: number | null }>;
    avgBefore: number;
    avgAfter: number;
    appliedBy: string;
    writeAuditLog?: boolean;
  },
  currentDb: DatabaseState,
): Promise<void> {
  const pairId = `${payload.classId}__${payload.subjectId}`;
  const gradeRef = doc(db, 'classSubjectGrades', pairId);

  const recordsMap: Record<string, GradeEntryStored> = {};
  const katrolMap: Record<string, number | null> = {};
  for (const g of currentDb.grades) {
    if (g.classId === payload.classId && g.subjectId === payload.subjectId) {
      recordsMap[g.studentId] = {
        scores: sanitizeScoresMap(g.scores),
        catatanGuru: String(g.catatanGuru ?? '').slice(0, 300),
        updatedAt: g.updatedAt || new Date().toISOString(),
      };
      if (g.katrolScore !== null && g.katrolScore !== undefined) {
        katrolMap[g.studentId] = g.katrolScore;
      }
    }
  }

  let affectedCount = 0;
  for (const item of payload.updates) {
    const val =
      item.katrolScore === null || item.katrolScore === undefined
        ? null
        : Math.max(0, Math.min(100, Math.round(Number(item.katrolScore) * 10) / 10));
    katrolMap[item.studentId] = val;
    if (val !== null) affectedCount += 1;
  }

  const batch = writeBatch(db);
  const ts = serverTimestamp();

  batch.set(gradeRef, {
    classId: payload.classId,
    subjectId: payload.subjectId,
    records: recordsMap,
    katrolScores: katrolMap,
    updatedAt: ts,
  });

  if (payload.writeAuditLog !== false) {
    const log: KatrolLog = {
      id: makeId('ktrl'),
      classId: payload.classId,
      subjectId: payload.subjectId,
      metode: payload.metode,
      params: payload.params,
      affectedCount,
      avgBefore: payload.avgBefore,
      avgAfter: payload.avgAfter,
      appliedAt: new Date().toISOString(),
      appliedBy: String(payload.appliedBy || currentDb.config.wakaKurikulum).slice(0, 120),
    };
    batch.set(doc(db, 'school', 'katrolLogs'), {
      items: [log, ...(currentDb.katrolLogs ?? [])].slice(0, 50),
      updatedAt: ts,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classSubjectGrades/${pairId}`);
  }
}

export async function resetKatrolDoc(
  classId: string,
  subjectId: string,
  currentDb: DatabaseState,
): Promise<void> {
  const pairId = `${classId}__${subjectId}`;
  const ref = doc(db, 'classSubjectGrades', pairId);
  const existsInDb = currentDb.grades.some(
    (g) => g.classId === classId && g.subjectId === subjectId,
  );
  if (!existsInDb) return;
  try {
    await updateDoc(ref, {
      katrolScores: {},
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `classSubjectGrades/${pairId}`);
  }
}

export async function savePtsMetaBatchDoc(
  records: Array<{
    studentId: string;
    sakit?: number;
    izin?: number;
    alpha?: number;
    catatanWali?: string;
  }>,
  currentDb: DatabaseState,
): Promise<void> {
  const grouped = new Map<string, Record<string, PtsStudentMeta>>();
  for (const item of records) {
    const stu = currentDb.students.find((s) => s.id === item.studentId);
    if (!stu) continue;
    if (!grouped.has(stu.classId)) {
      const existingMap: Record<string, PtsStudentMeta> = {};
      for (const s of currentDb.students) {
        if (s.classId === stu.classId && currentDb.ptsMeta?.[s.id]) {
          existingMap[s.id] = sanitizePtsMeta(currentDb.ptsMeta[s.id]);
        }
      }
      grouped.set(stu.classId, existingMap);
    }
    const map = grouped.get(stu.classId)!;
    map[item.studentId] = sanitizePtsMeta(item);
  }

  for (const [cid, nextMap] of grouped.entries()) {
    const ref = doc(db, 'classPtsMeta', cid);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          classId: cid,
          records: nextMap,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          records: nextMap,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `classPtsMeta/${cid}`);
    }
  }
}

export async function createStaffInviteDoc(
  payload: {
    email: string;
    nama: string;
    nip?: string;
    role: RoleMode;
    subjectIds: string[];
    teachingAssignments?: string[];
    waliClassId: string;
    isKokurikulerCoordinator?: boolean;
    isEkstrakurikulerCoordinator?: boolean;
    active: boolean;
    syncToCatalog?: boolean;
  },
  currentUsers: UserAccount[],
  currentDb?: DatabaseState,
): Promise<void> {
  const emailLower = payload.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
    throw new Error('Format alamat email Google tidak valid.');
  }
  if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL) {
    throw new Error('Email ini sudah menjadi Admin Utama Urusan Kurikulum.');
  }
  const inviteId = await sha256Hex(emailLower);
  if (currentUsers.some((u) => u.id === inviteId || (u.email ?? '').toLowerCase() === emailLower)) {
    throw new Error('Alamat email Google ini sudah terdaftar.');
  }

  const cleanNama = payload.nama.trim().slice(0, 120);
  if (!cleanNama) throw new Error('Nama lengkap wajib diisi.');
  const cleanNip = sanitizeNip(payload.nip);
  const cleanRole: RoleMode =
    payload.role === 'kurikulum'
      ? 'kurikulum'
      : payload.role === 'kepala_sekolah'
        ? 'kepala_sekolah'
        : 'guru';
  const knownSubjectIds = (currentDb?.subjects ?? []).map((s) => s.id);
  const cleanAssignments =
    cleanRole === 'guru'
      ? sanitizeTeachingAssignmentsList(payload.teachingAssignments)
      : payload.teachingAssignments !== undefined
        ? []
        : undefined;
  const cleanSubjects =
    cleanRole === 'guru'
      ? (cleanAssignments !== undefined
          ? deriveSubjectIdsFromPairs(cleanAssignments, knownSubjectIds)
          : payload.subjectIds.slice(0, 50))
      : [];
  const cleanWali = cleanRole === 'guru' ? String(payload.waliClassId ?? '').slice(0, 128) : '';

  const dirSnap = await getDoc(doc(db, 'schoolStaff', 'directory'));
  const currentItems = (dirSnap.exists() ? dirSnap.data().items : {}) as Record<string, StaffDirectoryEntry>;
  const nowIso = new Date().toISOString();

  currentItems[inviteId] = {
    id: inviteId,
    email: emailLower,
    nama: cleanNama,
    nip: cleanNip,
    role: cleanRole,
    subjectIds: cleanSubjects,
    ...(cleanAssignments !== undefined ? { teachingAssignments: cleanAssignments } : {}),
    waliClassId: cleanWali,
    isKokurikulerCoordinator: cleanRole === 'guru' ? payload.isKokurikulerCoordinator === true : false,
    isEkstrakurikulerCoordinator: cleanRole === 'guru' ? payload.isEkstrakurikulerCoordinator === true : false,
    active: payload.active !== false,
    claimedUid: null,
    createdAt: nowIso,
  };

  const batch = writeBatch(db);
  const ts = serverTimestamp();

  batch.set(doc(db, 'staffAccess', inviteId), {
    id: inviteId,
    email: emailLower,
    nama: cleanNama,
    nip: cleanNip,
    role: cleanRole,
    subjectIds: cleanSubjects,
    ...(cleanAssignments !== undefined ? { teachingAssignments: cleanAssignments } : {}),
    waliClassId: cleanWali,
    isKokurikulerCoordinator: cleanRole === 'guru' ? payload.isKokurikulerCoordinator === true : false,
    isEkstrakurikulerCoordinator: cleanRole === 'guru' ? payload.isEkstrakurikulerCoordinator === true : false,
    active: payload.active !== false,
    createdAt: ts,
    updatedAt: ts,
  });

  batch.set(doc(db, 'schoolStaff', 'directory'), {
    items: currentItems,
    updatedAt: ts,
  });

  if (payload.syncToCatalog !== false && currentDb) {
    const nameKey = normalizeNameKey(cleanNama);
    let catalogChanged = false;
    const subjectsMap: Record<string, Subject> = {};
    for (const s of currentDb.subjects) {
      const assigned = cleanRole === 'guru' && cleanSubjects.includes(s.id);
      const sameName = Boolean(nameKey) && normalizeNameKey(s.guruPengampu) === nameKey;
      const otherActiveOwnerMatchesCurrent = currentUsers.some(
        (u) =>
          u.id !== inviteId &&
          u.active &&
          u.role === 'guru' &&
          (u.subjectIds ?? []).includes(s.id) &&
          normalizeNameKey(u.nama) === normalizeNameKey(s.guruPengampu),
      );
      if ((assigned && !otherActiveOwnerMatchesCurrent) || sameName) {
        if (s.guruPengampu !== cleanNama || sanitizeNip(s.nipGuru) !== cleanNip) {
          subjectsMap[s.id] = sanitizeSubject({
            ...s,
            guruPengampu: cleanNama,
            nipGuru: cleanNip,
          });
          catalogChanged = true;
        } else {
          subjectsMap[s.id] = sanitizeSubject(s);
        }
      } else {
        subjectsMap[s.id] = sanitizeSubject(s);
      }
    }

    const classesMap: Record<string, Classroom> = {};
    for (const c of currentDb.classes) {
      const assigned = cleanRole === 'guru' && cleanWali === c.id;
      const sameName = Boolean(nameKey) && normalizeNameKey(c.waliKelas) === nameKey;
      if (assigned || sameName) {
        if (c.waliKelas !== cleanNama || sanitizeNip(c.nipWaliKelas) !== cleanNip) {
          classesMap[c.id] = sanitizeClass({
            ...c,
            waliKelas: cleanNama,
            nipWaliKelas: cleanNip,
          });
          catalogChanged = true;
        } else {
          classesMap[c.id] = sanitizeClass(c);
        }
      } else {
        classesMap[c.id] = sanitizeClass(c);
      }
    }

    if (catalogChanged) {
      batch.update(doc(db, 'school', 'catalog'), {
        subjects: subjectsMap,
        classes: classesMap,
        updatedAt: ts,
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staffAccess/${inviteId}`);
  }
}

export async function updateStaffInviteDoc(
  inviteId: string,
  payload: {
    nama?: string;
    nip?: string;
    role?: RoleMode;
    subjectIds?: string[];
    teachingAssignments?: string[];
    waliClassId?: string;
    isKokurikulerCoordinator?: boolean;
    isEkstrakurikulerCoordinator?: boolean;
    active?: boolean;
    syncToCatalog?: boolean;
  },
  currentUsers: UserAccount[],
  currentDb?: DatabaseState,
): Promise<void> {
  const target = currentUsers.find((u) => u.id === inviteId);
  if (!target) throw new Error('Akun pengguna tidak ditemukan.');

  const cleanNama = (payload.nama !== undefined ? payload.nama : target.nama).trim().slice(0, 120) || target.nama;
  const cleanRole: RoleMode =
    payload.role === 'kurikulum'
      ? 'kurikulum'
      : payload.role === 'kepala_sekolah'
        ? 'kepala_sekolah'
        : payload.role === 'guru'
          ? 'guru'
          : target.role;
  const knownSubjectIds = (currentDb?.subjects ?? []).map((s) => s.id);
  const cleanAssignments =
    cleanRole === 'guru'
      ? (payload.teachingAssignments !== undefined
          ? sanitizeTeachingAssignmentsList(payload.teachingAssignments) ?? []
          : sanitizeTeachingAssignmentsList(target.teachingAssignments))
      : payload.teachingAssignments !== undefined || target.teachingAssignments !== undefined
        ? []
        : undefined;
  const cleanSubjects =
    cleanRole === 'guru'
      ? (cleanAssignments !== undefined
          ? deriveSubjectIdsFromPairs(cleanAssignments, knownSubjectIds)
          : (payload.subjectIds !== undefined ? payload.subjectIds : target.subjectIds).slice(0, 50))
      : [];
  const cleanWali =
    cleanRole === 'guru'
      ? String(payload.waliClassId !== undefined ? payload.waliClassId : target.waliClassId).slice(0, 128)
      : '';
  const nextActive = payload.active !== undefined ? Boolean(payload.active) : target.active;

  const dirSnap = await getDoc(doc(db, 'schoolStaff', 'directory'));
  const currentItems = (dirSnap.exists() ? dirSnap.data().items : {}) as Record<string, StaffDirectoryEntry>;
  const existingEntry = currentItems[inviteId];
  const emailLower = (existingEntry?.email ?? target.email ?? '').toLowerCase();
  const cleanNip =
    payload.nip !== undefined
      ? sanitizeNip(payload.nip)
      : sanitizeNip(target.nip ?? existingEntry?.nip);

  const nextIsKoku =
    cleanRole === 'guru'
      ? (payload.isKokurikulerCoordinator !== undefined
          ? Boolean(payload.isKokurikulerCoordinator)
          : target.isKokurikulerCoordinator === true)
      : false;
  const nextIsEkstra =
    cleanRole === 'guru'
      ? (payload.isEkstrakurikulerCoordinator !== undefined
          ? Boolean(payload.isEkstrakurikulerCoordinator)
          : target.isEkstrakurikulerCoordinator === true)
      : false;

  currentItems[inviteId] = {
    id: inviteId,
    email: emailLower,
    nama: cleanNama,
    nip: cleanNip,
    role: cleanRole,
    subjectIds: cleanSubjects,
    ...(cleanAssignments !== undefined ? { teachingAssignments: cleanAssignments } : {}),
    waliClassId: cleanWali,
    isKokurikulerCoordinator: nextIsKoku,
    isEkstrakurikulerCoordinator: nextIsEkstra,
    active: nextActive,
    claimedUid: existingEntry?.claimedUid ?? target.claimedUid ?? null,
    createdAt: existingEntry?.createdAt ?? target.createdAt,
  };

  const batch = writeBatch(db);
  const ts = serverTimestamp();

  batch.update(doc(db, 'staffAccess', inviteId), {
    nama: cleanNama,
    nip: cleanNip,
    role: cleanRole,
    subjectIds: cleanSubjects,
    ...(cleanAssignments !== undefined ? { teachingAssignments: cleanAssignments } : {}),
    waliClassId: cleanWali,
    isKokurikulerCoordinator: nextIsKoku,
    isEkstrakurikulerCoordinator: nextIsEkstra,
    active: nextActive,
    updatedAt: ts,
  });

  batch.set(doc(db, 'schoolStaff', 'directory'), {
    items: currentItems,
    updatedAt: ts,
  });

  const claimedUid = currentItems[inviteId].claimedUid;
  if (claimedUid) {
    const profileSnap = await getDoc(doc(db, 'userProfiles', claimedUid));
    if (profileSnap.exists()) {
      batch.update(doc(db, 'userProfiles', claimedUid), {
        nama: cleanNama,
        nip: cleanNip,
        role: cleanRole,
        subjectIds: cleanSubjects,
        ...(cleanAssignments !== undefined ? { teachingAssignments: cleanAssignments } : {}),
        waliClassId: cleanWali,
        active: nextActive,
        updatedAt: ts,
      });
    }
    if (cleanRole !== 'kurikulum' || !nextActive) {
      batch.delete(doc(db, 'admins', claimedUid));
    } else {
      batch.set(doc(db, 'admins', claimedUid), {
        uid: claimedUid,
        nama: cleanNama,
        createdAt: ts,
      });
    }
  }

  if (payload.syncToCatalog !== false && currentDb) {
    const prevNameKey = normalizeNameKey(target.nama);
    const nextNameKey = normalizeNameKey(cleanNama);
    const identityChanged =
      prevNameKey !== nextNameKey || sanitizeNip(target.nip) !== cleanNip;

    let catalogChanged = false;
    const subjectsMap: Record<string, Subject> = {};
    for (const s of currentDb.subjects) {
      const assigned = cleanRole === 'guru' && cleanSubjects.includes(s.id);
      const subNameKey = normalizeNameKey(s.guruPengampu);
      const otherActiveOwnerMatchesCurrent = currentUsers.some(
        (u) =>
          u.id !== inviteId &&
          u.active &&
          u.role === 'guru' &&
          (u.subjectIds ?? []).includes(s.id) &&
          normalizeNameKey(u.nama) === subNameKey,
      );
      const matchesIdentity =
        (Boolean(nextNameKey) && subNameKey === nextNameKey) ||
        (identityChanged && Boolean(prevNameKey) && subNameKey === prevNameKey);

      if ((assigned && !otherActiveOwnerMatchesCurrent) || matchesIdentity) {
        if (s.guruPengampu !== cleanNama || sanitizeNip(s.nipGuru) !== cleanNip) {
          subjectsMap[s.id] = sanitizeSubject({
            ...s,
            guruPengampu: cleanNama,
            nipGuru: cleanNip,
          });
          catalogChanged = true;
        } else {
          subjectsMap[s.id] = sanitizeSubject(s);
        }
      } else {
        subjectsMap[s.id] = sanitizeSubject(s);
      }
    }

    const classesMap: Record<string, Classroom> = {};
    for (const c of currentDb.classes) {
      const assigned = cleanRole === 'guru' && cleanWali === c.id;
      const clsNameKey = normalizeNameKey(c.waliKelas);
      const matchesIdentity =
        (Boolean(nextNameKey) && clsNameKey === nextNameKey) ||
        (identityChanged && Boolean(prevNameKey) && clsNameKey === prevNameKey);

      if (assigned || matchesIdentity) {
        if (c.waliKelas !== cleanNama || sanitizeNip(c.nipWaliKelas) !== cleanNip) {
          classesMap[c.id] = sanitizeClass({
            ...c,
            waliKelas: cleanNama,
            nipWaliKelas: cleanNip,
          });
          catalogChanged = true;
        } else {
          classesMap[c.id] = sanitizeClass(c);
        }
      } else {
        classesMap[c.id] = sanitizeClass(c);
      }
    }

    if (catalogChanged) {
      batch.update(doc(db, 'school', 'catalog'), {
        subjects: subjectsMap,
        classes: classesMap,
        updatedAt: ts,
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staffAccess/${inviteId}`);
  }
}

export async function syncAllTeachersToCatalogDoc(
  currentDb: DatabaseState,
): Promise<{ updatedSubjects: number; updatedClasses: number; updatedUsers: number }> {
  const dirSnap = await getDoc(doc(db, 'schoolStaff', 'directory'));
  const currentItems = (dirSnap.exists() ? dirSnap.data().items : {}) as Record<
    string,
    StaffDirectoryEntry
  >;

  const batch = writeBatch(db);
  const ts = serverTimestamp();

  let updatedUsers = 0;
  let updatedSubjects = 0;
  let updatedClasses = 0;

  // Step 1: Backfill missing NIP on registered users from matching subjects/classes
  const inferNipForEntry = (entry: StaffDirectoryEntry): string => {
    const existing = sanitizeNip(entry.nip);
    if (existing) return existing;
    for (const sid of entry.subjectIds ?? []) {
      const sub = currentDb.subjects.find((s) => s.id === sid);
      const nip = sanitizeNip(sub?.nipGuru);
      if (nip) return nip;
    }
    if (entry.waliClassId) {
      const cls = currentDb.classes.find((c) => c.id === entry.waliClassId);
      const nip = sanitizeNip(cls?.nipWaliKelas);
      if (nip) return nip;
    }
    const nameKey = normalizeNameKey(entry.nama);
    if (nameKey) {
      for (const s of currentDb.subjects) {
        if (normalizeNameKey(s.guruPengampu) === nameKey) {
          const nip = sanitizeNip(s.nipGuru);
          if (nip) return nip;
        }
      }
      for (const c of currentDb.classes) {
        if (normalizeNameKey(c.waliKelas) === nameKey) {
          const nip = sanitizeNip(c.nipWaliKelas);
          if (nip) return nip;
        }
      }
    }
    return '';
  };

  for (const [inviteId, entry] of Object.entries(currentItems)) {
    const currentNip = sanitizeNip(entry.nip);
    const resolvedNip = inferNipForEntry(entry);
    if (!currentNip && resolvedNip) {
      currentItems[inviteId] = { ...entry, nip: resolvedNip };
      batch.update(doc(db, 'staffAccess', inviteId), {
        nip: resolvedNip,
        updatedAt: ts,
      });
      if (entry.claimedUid) {
        const profileSnap = await getDoc(doc(db, 'userProfiles', entry.claimedUid));
        if (profileSnap.exists()) {
          batch.update(doc(db, 'userProfiles', entry.claimedUid), {
            nip: resolvedNip,
            updatedAt: ts,
          });
        }
      }
      updatedUsers += 1;
    }
  }

  if (updatedUsers > 0) {
    batch.set(doc(db, 'schoolStaff', 'directory'), {
      items: currentItems,
      updatedAt: ts,
    });
  }

  // Step 2: Build canonical (nama, nip) registry
  const canonicalByName = new Map<string, { nama: string; nip: string }>();
  const wakaName = String(currentDb.config.wakaKurikulum ?? '').trim();
  const wakaKey = normalizeNameKey(wakaName);
  const wakaNip = sanitizeNip(currentDb.config.nipWakaKurikulum);
  if (wakaKey) {
    canonicalByName.set(wakaKey, { nama: wakaName, nip: wakaNip });
  }

  const subjectOwners = new Map<string, StaffDirectoryEntry[]>();
  const classOwners = new Map<string, StaffDirectoryEntry[]>();

  for (const entry of Object.values(currentItems)) {
    const key = normalizeNameKey(entry.nama);
    const nip = sanitizeNip(entry.nip);
    if (key) {
      canonicalByName.set(key, { nama: entry.nama.trim(), nip });
    }
    if (entry.active && entry.role === 'guru') {
      for (const sid of entry.subjectIds ?? []) {
        const list = subjectOwners.get(sid) ?? [];
        list.push(entry);
        subjectOwners.set(sid, list);
      }
      if (entry.waliClassId) {
        const list = classOwners.get(entry.waliClassId) ?? [];
        list.push(entry);
        classOwners.set(entry.waliClassId, list);
      }
    }
  }

  for (const s of currentDb.subjects) {
    const key = normalizeNameKey(s.guruPengampu);
    const nip = sanitizeNip(s.nipGuru);
    if (key && nip && !canonicalByName.has(key)) {
      canonicalByName.set(key, { nama: s.guruPengampu.trim(), nip });
    }
  }
  for (const c of currentDb.classes) {
    const key = normalizeNameKey(c.waliKelas);
    const nip = sanitizeNip(c.nipWaliKelas);
    if (key && nip && !canonicalByName.has(key)) {
      canonicalByName.set(key, { nama: c.waliKelas.trim(), nip });
    }
  }

  // Step 3: Propagate canonical (nama, nip) to subjects & classes
  const subjectsMap: Record<string, Subject> = {};
  for (const s of currentDb.subjects) {
    const owners = subjectOwners.get(s.id) ?? [];
    const curKey = normalizeNameKey(s.guruPengampu);
    let targetNama = s.guruPengampu;
    let targetNip = sanitizeNip(s.nipGuru);

    if (owners.length === 1) {
      targetNama = owners[0].nama.trim();
      targetNip = sanitizeNip(owners[0].nip);
    } else if (owners.length > 1) {
      const matched = owners.find((o) => normalizeNameKey(o.nama) === curKey) ?? owners[0];
      targetNama = matched.nama.trim();
      targetNip = sanitizeNip(matched.nip);
    } else if (curKey && canonicalByName.has(curKey)) {
      const canon = canonicalByName.get(curKey)!;
      targetNama = canon.nama;
      if (canon.nip) targetNip = canon.nip;
    }

    if (targetNama !== s.guruPengampu || targetNip !== sanitizeNip(s.nipGuru)) {
      subjectsMap[s.id] = sanitizeSubject({
        ...s,
        guruPengampu: targetNama,
        nipGuru: targetNip,
      });
      updatedSubjects += 1;
    } else {
      subjectsMap[s.id] = sanitizeSubject(s);
    }
  }

  const classesMap: Record<string, Classroom> = {};
  for (const c of currentDb.classes) {
    const owners = classOwners.get(c.id) ?? [];
    const curKey = normalizeNameKey(c.waliKelas);
    let targetNama = c.waliKelas;
    let targetNip = sanitizeNip(c.nipWaliKelas);

    if (owners.length === 1) {
      targetNama = owners[0].nama.trim();
      targetNip = sanitizeNip(owners[0].nip);
    } else if (owners.length > 1) {
      const matched = owners.find((o) => normalizeNameKey(o.nama) === curKey) ?? owners[0];
      targetNama = matched.nama.trim();
      targetNip = sanitizeNip(matched.nip);
    } else if (curKey && canonicalByName.has(curKey)) {
      const canon = canonicalByName.get(curKey)!;
      targetNama = canon.nama;
      if (canon.nip) targetNip = canon.nip;
    }

    if (targetNama !== c.waliKelas || targetNip !== sanitizeNip(c.nipWaliKelas)) {
      classesMap[c.id] = sanitizeClass({
        ...c,
        waliKelas: targetNama,
        nipWaliKelas: targetNip,
      });
      updatedClasses += 1;
    } else {
      classesMap[c.id] = sanitizeClass(c);
    }
  }

  if (updatedSubjects > 0 || updatedClasses > 0) {
    batch.update(doc(db, 'school', 'catalog'), {
      subjects: subjectsMap,
      classes: classesMap,
      updatedAt: ts,
    });
  }

  if (updatedUsers > 0 || updatedSubjects > 0 || updatedClasses > 0) {
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'school/catalog');
    }
  }

  return { updatedSubjects, updatedClasses, updatedUsers };
}

export async function deleteStaffInviteDoc(inviteId: string): Promise<void> {
  const dirSnap = await getDoc(doc(db, 'schoolStaff', 'directory'));
  const currentItems = (dirSnap.exists() ? dirSnap.data().items : {}) as Record<string, StaffDirectoryEntry>;
  const entry = currentItems[inviteId];
  delete currentItems[inviteId];

  const batch = writeBatch(db);
  const ts = serverTimestamp();

  batch.delete(doc(db, 'staffAccess', inviteId));
  batch.set(doc(db, 'schoolStaff', 'directory'), {
    items: currentItems,
    updatedAt: ts,
  });

  if (entry?.claimedUid) {
    batch.delete(doc(db, 'userProfiles', entry.claimedUid));
    batch.delete(doc(db, 'admins', entry.claimedUid));
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staffAccess/${inviteId}`);
  }
}

export async function saveTeacherJournalDoc(
  payload: {
    id?: string;
    classId: string;
    subjectId: string;
    tanggal: string;
    jamKe: string;
    tp: string;
    materi: string;
    kegiatanPembelajaran: string;
    absentStudents: Array<{
      studentId: string;
      nama: string;
      noAbsen?: number;
      status: 'S' | 'I' | 'A';
    }>;
    catatanKendala?: string;
    refleksiTindakLanjut?: string;
    fotoDataUrl: string;
  },
  currentUser: UserAccount,
  currentDb: DatabaseState,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');

  const classId = sanitizeId(payload.classId, 'cls');
  const subjectId = sanitizeId(payload.subjectId, 'sub');
  if (!currentDb.classes.some((c) => c.id === classId)) {
    throw new Error('Kelas tidak ditemukan.');
  }
  const subject = currentDb.subjects.find((s) => s.id === subjectId);
  if (!subject) {
    throw new Error('Mata pelajaran tidak ditemukan.');
  }

  const tanggalRaw = String(payload.tanggal ?? '').trim();
  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(tanggalRaw)
    ? tanggalRaw
    : new Date().toISOString().slice(0, 10);
  const jamKe = String(payload.jamKe ?? '').trim().slice(0, 30);
  const tp = String(payload.tp ?? '').trim().slice(0, 400);
  const materi = String(payload.materi ?? '').trim().slice(0, 240);
  const kegiatanPembelajaran = String(payload.kegiatanPembelajaran ?? '').trim().slice(0, 2000);
  const catatanKendala = String(payload.catatanKendala ?? '').trim().slice(0, 1000);
  const refleksiTindakLanjut = String(payload.refleksiTindakLanjut ?? '').trim().slice(0, 1000);

  if (!tp) throw new Error('Tujuan Pembelajaran (TP) wajib diisi.');
  if (!materi) throw new Error('Materi pembelajaran wajib diisi.');
  if (!kegiatanPembelajaran) throw new Error('Kegiatan pembelajaran wajib diisi.');

  const fotoDataUrl = String(payload.fotoDataUrl ?? '').trim();
  if (fotoDataUrl.length > 220000) {
    throw new Error('Ukuran foto terlalu besar setelah dikompresi. Silakan pilih foto lain.');
  }
  if (fotoDataUrl && !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(fotoDataUrl)) {
    throw new Error('Format foto kegiatan harus berupa gambar JPG, PNG, atau WebP.');
  }

  const cleanAbsent = (payload.absentStudents ?? []).slice(0, 60).map((item) => {
    const cleanNo = normalizeNoAbsen(item.noAbsen);
    const status: 'S' | 'I' | 'A' =
      item.status === 'S' || item.status === 'I' || item.status === 'A'
        ? item.status
        : 'A';
    return {
      studentId: sanitizeId(item.studentId, 'stu'),
      nama: String(item.nama ?? '').trim().slice(0, 120) || 'Siswa',
      ...(cleanNo !== undefined ? { noAbsen: cleanNo } : {}),
      status,
    };
  });

  const resolvedGuruNama =
    currentUser.role === 'guru'
      ? (currentUser.nama || subject.guruPengampu || 'Guru Mapel').trim().slice(0, 120)
      : (currentUser.nama || subject.guruPengampu || 'Urusan Kurikulum').trim().slice(0, 120);
  const resolvedGuruNip = sanitizeNip(
    currentUser.role === 'guru'
      ? currentUser.nip || subject.nipGuru
      : currentUser.nip || subject.nipGuru,
  );

  const isEditing = Boolean(payload.id);
  const journalId = payload.id ? sanitizeId(payload.id, 'jrn') : makeId('jrn');
  const path = `teacherJournals/${journalId}`;
  const ref = doc(db, 'teacherJournals', journalId);
  const ts = serverTimestamp();

  if (!isEditing) {
    try {
      await setDoc(ref, {
        id: journalId,
        classId,
        subjectId,
        tanggal,
        jamKe,
        tp,
        materi,
        kegiatanPembelajaran,
        absentStudents: cleanAbsent,
        catatanKendala,
        refleksiTindakLanjut,
        fotoDataUrl,
        guruUid: uid,
        guruNama: resolvedGuruNama || 'Guru Mapel',
        guruNip: resolvedGuruNip,
        createdAt: ts,
        updatedAt: ts,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, {
        classId,
        subjectId,
        tanggal,
        jamKe,
        tp,
        materi,
        kegiatanPembelajaran,
        absentStudents: cleanAbsent,
        catatanKendala,
        refleksiTindakLanjut,
        fotoDataUrl,
        guruNama: resolvedGuruNama || 'Guru Mapel',
        guruNip: resolvedGuruNip,
        updatedAt: ts,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
}

export async function deleteTeacherJournalDoc(journalId: string): Promise<void> {
  const cleanId = sanitizeId(journalId, 'jrn');
  const path = `teacherJournals/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'teacherJournals', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveDailyAttendanceDoc(
  payload: {
    classId: string;
    tanggal: string;
    records: Record<string, DailyAttendanceStatus>;
  },
  currentUser: UserAccount,
  currentDb: DatabaseState,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');

  const classId = sanitizeId(payload.classId, 'cls');
  if (!currentDb.classes.some((c) => c.id === classId)) {
    throw new Error('Kelas tidak ditemukan.');
  }

  const tanggalRaw = String(payload.tanggal ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalRaw)) {
    throw new Error('Format tanggal absensi harian tidak valid.');
  }

  const cleanRecords: Record<string, DailyAttendanceStatus> = {};
  for (const [stuId, status] of Object.entries(payload.records ?? {}).slice(0, 200)) {
    if (status === 'S' || status === 'I' || status === 'A') {
      cleanRecords[sanitizeId(stuId, 'stu')] = status;
    }
  }

  const pairId = `${classId}__${tanggalRaw}`;
  const path = `classDailyAttendance/${pairId}`;
  try {
    await setDoc(doc(db, 'classDailyAttendance', pairId), {
      classId,
      tanggal: tanggalRaw,
      records: cleanRecords,
      recordedByUid: uid,
      recordedByNama: (currentUser.nama || 'Wali Kelas').trim().slice(0, 120) || 'Wali Kelas',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchDailyAttendanceByClassDate(
  classId: string,
  tanggal: string,
): Promise<DailyAttendanceRecord | null> {
  if (!auth.currentUser) return null;
  const cleanClassId = sanitizeId(classId, 'cls');
  const tanggalRaw = String(tanggal ?? '').trim();
  if (!cleanClassId || !/^\d{4}-\d{2}-\d{2}$/.test(tanggalRaw)) {
    return null;
  }
  const pairId = `${cleanClassId}__${tanggalRaw}`;
  try {
    const snap = await getDoc(doc(db, 'classDailyAttendance', pairId));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const rawRecords = (raw.records ?? {}) as Record<string, unknown>;
    const cleanRecs: Record<string, DailyAttendanceStatus> = {};
    for (const [stuId, st] of Object.entries(rawRecords)) {
      if (st === 'S' || st === 'I' || st === 'A') {
        cleanRecs[stuId] = st;
      }
    }
    const updatedRaw = raw.updatedAt;
    const updatedIso =
      updatedRaw instanceof Timestamp
        ? updatedRaw.toDate().toISOString()
        : typeof updatedRaw === 'string'
          ? updatedRaw
          : '';
    return {
      pairId: snap.id,
      classId: String(raw.classId ?? cleanClassId),
      tanggal: String(raw.tanggal ?? tanggalRaw).slice(0, 10),
      records: cleanRecs,
      recordedByUid: String(raw.recordedByUid ?? ''),
      recordedByNama: String(raw.recordedByNama ?? ''),
      updatedAt: updatedIso,
    };
  } catch {
    return null;
  }
}

export async function saveTeachingModuleDoc(
  payload: Omit<
    TeachingModule,
    'id' | 'guruUid' | 'guruNama' | 'guruNip' | 'createdAt' | 'updatedAt'
  > & {
    id?: string;
    guruNama?: string;
    guruNip?: string;
  },
  currentUser: UserAccount,
  currentDb: DatabaseState,
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');

  const subjectId = sanitizeId(payload.subjectId, 'sub');
  const subject = currentDb.subjects.find((s) => s.id === subjectId);
  if (!subject) throw new Error('Mata pelajaran tidak ditemukan.');

  const isEditing = Boolean(payload.id);
  const moduleId = payload.id ? sanitizeId(payload.id, 'mod') : makeId('mod');
  const path = `teachingModules/${moduleId}`;
  const ref = doc(db, 'teachingModules', moduleId);
  const ts = serverTimestamp();

  const customGuruNama = String(payload.guruNama ?? '').trim();
  const resolvedGuruNama =
    (customGuruNama || currentUser.nama || subject.guruPengampu || 'Guru Mapel')
      .trim()
      .slice(0, 120) || 'Guru Mapel';
  const resolvedGuruNip = customGuruNama
    ? sanitizeNip(payload.guruNip)
    : sanitizeNip(currentUser.nip || subject.nipGuru);

  const tingkat: '7' | '8' | '9' =
    payload.tingkat === '8' || payload.tingkat === '9' ? payload.tingkat : '7';

  const cleanDoc = {
    tingkat,
    fase: String(payload.fase || 'Fase D').trim().slice(0, 30) || 'Fase D',
    subjectId,
    subjectNama: String(payload.subjectNama || subject.nama).trim().slice(0, 120) || subject.nama,
    semester: payload.semester === 'Genap' ? ('Genap' as const) : ('Ganjil' as const),
    tahunAjaran:
      String(payload.tahunAjaran || currentDb.config.tahunAjaran || '2026/2027')
        .trim()
        .slice(0, 30) || '2026/2027',
    alokasiJp: String(payload.alokasiJp || '2 x 40 Menit (2 JP)').trim().slice(0, 80),
    modelPembelajaran: String(payload.modelPembelajaran || 'Problem-Based Learning (PBL)')
      .trim()
      .slice(0, 80),
    kompetensiAwal: String(payload.kompetensiAwal ?? '').trim().slice(0, 2000),
    profilPelajarPancasila: (payload.profilPelajarPancasila ?? [])
      .map((v) => String(v ?? '').trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 8),
    saranaPrasarana: String(payload.saranaPrasarana ?? '').trim().slice(0, 2000),
    targetPesertaDidik: String(payload.targetPesertaDidik ?? '').trim().slice(0, 2000),
    topikMateri: String(payload.topikMateri ?? '').trim().slice(0, 240),
    tujuanPembelajaran: String(payload.tujuanPembelajaran ?? '').trim().slice(0, 1200),
    pemahamanBermakna: String(payload.pemahamanBermakna ?? '').trim().slice(0, 2000),
    pertanyaanPemantik: (payload.pertanyaanPemantik ?? [])
      .map((v) => String(v ?? '').trim().slice(0, 400))
      .filter(Boolean)
      .slice(0, 10),
    kegiatanPendahuluan: String(payload.kegiatanPendahuluan ?? '').trim().slice(0, 4000),
    kegiatanInti: String(payload.kegiatanInti ?? '').trim().slice(0, 8000),
    kegiatanPenutup: String(payload.kegiatanPenutup ?? '').trim().slice(0, 4000),
    asesmenDiagnostik: String(payload.asesmenDiagnostik ?? '').trim().slice(0, 3000),
    asesmenFormatif: String(payload.asesmenFormatif ?? '').trim().slice(0, 3000),
    asesmenSumatif: String(payload.asesmenSumatif ?? '').trim().slice(0, 3000),
    rubrikPenilaian: String(payload.rubrikPenilaian ?? '').trim().slice(0, 6000),
    kktpDeskripsi: String(payload.kktpDeskripsi ?? '').trim().slice(0, 3000),
    lkpdJudul: String(payload.lkpdJudul ?? '').trim().slice(0, 240),
    lkpdPetunjuk: String(payload.lkpdPetunjuk ?? '').trim().slice(0, 3000),
    lkpdTugas: String(payload.lkpdTugas ?? '').trim().slice(0, 8000),
    guruNama: resolvedGuruNama,
    guruNip: resolvedGuruNip,
    updatedAt: ts,
  };

  if (!cleanDoc.topikMateri) throw new Error('Topik/Materi Modul Ajar wajib diisi.');
  if (!cleanDoc.tujuanPembelajaran) throw new Error('Tujuan Pembelajaran wajib diisi.');
  if (!cleanDoc.kegiatanPendahuluan || !cleanDoc.kegiatanInti || !cleanDoc.kegiatanPenutup) {
    throw new Error('Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup) wajib diisi.');
  }

  if (!isEditing) {
    try {
      await setDoc(ref, {
        id: moduleId,
        ...cleanDoc,
        guruUid: uid,
        createdAt: ts,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, cleanDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  return moduleId;
}

export async function deleteTeachingModuleDoc(moduleId: string): Promise<void> {
  const cleanId = sanitizeId(moduleId, 'mod');
  const path = `teachingModules/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'teachingModules', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveTimetableDoc(
  rawTimetable: SchoolTimetable,
  currentUser: UserAccount,
  currentDb: DatabaseState,
): Promise<void> {
  const normalized = normalizeTimetableForDb(rawTimetable, currentDb);
  const cleanDays = normalized.days.slice(0, 7);
  const cleanCounts: Record<string, number> = {};
  for (const [d, val] of Object.entries(normalized.dayPeriodCounts).slice(0, 7)) {
    cleanCounts[d] = Math.max(0, Math.min(14, Math.round(Number(val) || 0)));
  }

  const cleanStartTimes: Record<string, string> = {};
  if (normalized.dayStartTimes) {
    for (const [d, val] of Object.entries(normalized.dayStartTimes).slice(0, 7)) {
      if (/^[0-2]\d:[0-5]\d$/.test(String(val ?? '').trim())) {
        cleanStartTimes[d] = String(val).trim();
      }
    }
  }
  const cleanDurations: Record<string, number> = {};
  if (normalized.dayPeriodDurations) {
    for (const [d, val] of Object.entries(normalized.dayPeriodDurations).slice(0, 7)) {
      cleanDurations[d] = Math.max(15, Math.min(120, Math.round(Number(val) || 40)));
    }
  }
  const cleanScheduledClassIds = Array.isArray(normalized.scheduledClassIds)
    ? normalized.scheduledClassIds.map((id) => String(id).trim()).filter(Boolean).slice(0, 100)
    : [];

  const payload: Record<string, unknown> = {
    days: cleanDays,
    dayPeriodCounts: cleanCounts,
    startTime: /^[0-2]\d:[0-5]\d$/.test(normalized.startTime) ? normalized.startTime : '07:00',
    periodDurationMinutes: Math.max(
      15,
      Math.min(120, Math.round(normalized.periodDurationMinutes) || 40),
    ),
    dayStartTimes: cleanStartTimes,
    dayPeriodDurations: cleanDurations,
    scheduledClassIds: cleanScheduledClassIds,
    signCity: String(normalized.signCity ?? '').trim().slice(0, 80),
    signDate: String(normalized.signDate ?? '').trim().slice(0, 20),
    breaks: normalized.breaks.slice(0, 30),
    loads: normalized.loads.slice(0, 1200),
    unavailable: normalized.unavailable.slice(0, 600),
    slots: normalized.slots.slice(0, 3000),
    updatedBy:
      (currentUser.nama || currentDb.config.wakaKurikulum || 'Kurikulum')
        .trim()
        .slice(0, 120) || 'Kurikulum',
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'school', 'timetable'), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'school/timetable');
  }
}

export async function saveProtaPromesPlanDoc(
  payload: Omit<ProtaPromesPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'> & { id?: string },
  currentUser: UserAccount,
  currentDb: DatabaseState,
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');

  const subjectId = sanitizeId(payload.subjectId, 'sub');
  const subject = currentDb.subjects.find((s) => s.id === subjectId);
  if (!subject) throw new Error('Mata pelajaran tidak ditemukan.');

  const isEditing = Boolean(payload.id);
  const planId = payload.id ? sanitizeId(payload.id, 'prota') : makeId('prota');
  const path = `protaPromesPlans/${planId}`;
  const ref = doc(db, 'protaPromesPlans', planId);
  const ts = serverTimestamp();

  const customGuruNama = String(payload.guruNama ?? '').trim();
  const resolvedGuruNama =
    (customGuruNama || currentUser.nama || subject.guruPengampu || 'Guru Mapel')
      .trim()
      .slice(0, 120) || 'Guru Mapel';
  const resolvedGuruNip = customGuruNama
    ? sanitizeNip(payload.guruNip)
    : sanitizeNip(currentUser.nip || subject.nipGuru);

  const tingkat: '7' | '8' | '9' =
    payload.tingkat === '8' || payload.tingkat === '9' ? payload.tingkat : '7';

  const cleanGanjil = sanitizeSemesterWeekConfig(payload.ganjilConfig, 'Ganjil');
  const cleanGenap = sanitizeSemesterWeekConfig(payload.genapConfig, 'Genap');
  const cleanItems = sanitizeProtaAtpItems(payload.items);

  if (cleanItems.length === 0) {
    throw new Error('Minimal harus ada 1 butir Tujuan Pembelajaran (TP) pada Prota/Promes.');
  }

  const cleanDoc = {
    subjectId,
    subjectNama: String(payload.subjectNama || subject.nama).trim().slice(0, 120) || subject.nama,
    tingkat,
    fase: String(payload.fase || 'Fase D').trim().slice(0, 30) || 'Fase D',
    tahunAjaran:
      String(payload.tahunAjaran || currentDb.config.tahunAjaran || '2026/2027')
        .trim()
        .slice(0, 30) || '2026/2027',
    cpSummary: String(payload.cpSummary ?? '').trim().slice(0, 6000),
    ganjilConfig: cleanGanjil,
    genapConfig: cleanGenap,
    items: cleanItems,
    guruNama: resolvedGuruNama,
    guruNip: resolvedGuruNip,
    updatedAt: ts,
  };

  if (!isEditing) {
    try {
      await setDoc(ref, {
        id: planId,
        ...cleanDoc,
        guruUid: uid,
        createdAt: ts,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, cleanDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  return planId;
}

export async function deleteProtaPromesPlanDoc(planId: string): Promise<void> {
  const cleanId = sanitizeId(planId, 'prota');
  const path = `protaPromesPlans/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'protaPromesPlans', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveCpAtpKktpPlanDoc(
  payload: Omit<CpAtpKktpPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'> & { id?: string },
  currentUser: UserAccount,
  currentDb: DatabaseState,
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');

  const subjectId = sanitizeId(payload.subjectId, 'sub');
  const subject = currentDb.subjects.find((s) => s.id === subjectId);
  if (!subject) throw new Error('Mata pelajaran tidak ditemukan.');

  const isEditing = Boolean(payload.id);
  const planId = payload.id ? sanitizeId(payload.id, 'cpkktp') : makeId('cpkktp');
  const path = `cpAtpKktpPlans/${planId}`;
  const ref = doc(db, 'cpAtpKktpPlans', planId);
  const ts = serverTimestamp();

  const customGuruNama = String(payload.guruNama ?? '').trim();
  const resolvedGuruNama =
    (customGuruNama || currentUser.nama || subject.guruPengampu || 'Guru Mapel')
      .trim()
      .slice(0, 120) || 'Guru Mapel';
  const resolvedGuruNip = customGuruNama
    ? sanitizeNip(payload.guruNip)
    : sanitizeNip(currentUser.nip || subject.nipGuru);

  const tingkat: '7' | '8' | '9' =
    payload.tingkat === '8' || payload.tingkat === '9' ? payload.tingkat : '7';

  const kktpThreshold = Math.max(40, Math.min(95, Math.round(Number(payload.kktpThreshold) || 75)));
  const cleanCpElemen = sanitizeCpElemenList(payload.cpElemen);
  const cleanAtpItems = sanitizeAtpDistribusiItems(payload.atpItems);
  const cleanIntervals = sanitizeKktpIntervals(payload.kktpIntervals, kktpThreshold);
  const cleanCover = sanitizeTeacherCoverConfig(payload.cover, {
    namaSekolah: currentDb.config.namaSekolah,
    tahunAjaran: currentDb.config.tahunAjaran,
  });

  if (cleanCpElemen.length === 0) {
    throw new Error('Minimal harus ada 1 Elemen Capaian Pembelajaran (CP).');
  }
  if (cleanAtpItems.length === 0) {
    throw new Error('Minimal harus ada 1 butir Alur Tujuan Pembelajaran (ATP).');
  }

  const cleanDoc = {
    subjectId,
    subjectNama: String(payload.subjectNama || subject.nama).trim().slice(0, 120) || subject.nama,
    tingkat,
    fase: String(payload.fase || 'Fase D').trim().slice(0, 30) || 'Fase D',
    tahunAjaran:
      String(payload.tahunAjaran || currentDb.config.tahunAjaran || '2026/2027')
        .trim()
        .slice(0, 30) || '2026/2027',
    referensiRegulasi: String(payload.referensiRegulasi ?? '').trim().slice(0, 240),
    cpElemen: cleanCpElemen,
    atpItems: cleanAtpItems,
    kktpThreshold,
    kktpMethod: sanitizeKktpMethod(payload.kktpMethod),
    kktpIntervals: cleanIntervals,
    cover: cleanCover,
    guruNama: resolvedGuruNama,
    guruNip: resolvedGuruNip,
    updatedAt: ts,
  };

  if (!isEditing) {
    try {
      await setDoc(ref, {
        id: planId,
        ...cleanDoc,
        guruUid: uid,
        createdAt: ts,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, cleanDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  return planId;
}

export async function deleteCpAtpKktpPlanDoc(planId: string): Promise<void> {
  const cleanId = sanitizeId(planId, 'cpkktp');
  const path = `cpAtpKktpPlans/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'cpAtpKktpPlans', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function buildSupervisionReviewId(
  targetType: SupervisionTargetType,
  targetId: string,
): string {
  const prefix = targetType === 'nilai' ? 'grd_' : 'jrn_';
  const clean = String(targetId ?? '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return `${prefix}${clean}`;
}

export async function saveSupervisionReviewDoc(
  payload: {
    targetType: SupervisionTargetType;
    targetId: string;
    classId: string;
    subjectId: string;
    guruUid?: string;
    guruNama?: string;
    status: SupervisionStatus;
    catatan: string;
  },
  currentUser: UserAccount,
): Promise<string> {
  const uid = auth.currentUser?.uid ?? currentUser.id;
  if (!uid) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');
  }
  if (currentUser.role !== 'kepala_sekolah' && currentUser.role !== 'kurikulum') {
    throw new Error('Hanya Kepala Sekolah atau Kurikulum yang dapat memberi persetujuan/revisi.');
  }
  const cleanCatatan = String(payload.catatan ?? '').trim().slice(0, 1000);
  if (payload.status === 'revisi' && !cleanCatatan) {
    throw new Error('Catatan revisi wajib diisi agar guru mengetahui bagian yang perlu diperbaiki.');
  }

  const reviewId = buildSupervisionReviewId(payload.targetType, payload.targetId);
  const path = `supervisionReviews/${reviewId}`;
  const ref = doc(db, 'supervisionReviews', reviewId);
  const ts = serverTimestamp();

  const existingSnap = await getDoc(ref);
  const commonData = {
    classId: String(payload.classId ?? '').slice(0, 128),
    subjectId: String(payload.subjectId ?? '').slice(0, 128),
    guruUid: String(payload.guruUid ?? '').slice(0, 128),
    guruNama: String(payload.guruNama ?? '').trim().slice(0, 120),
    status: payload.status,
    catatan: cleanCatatan,
    reviewerUid: uid,
    reviewerNama: (currentUser.nama || 'Kepala Sekolah').trim().slice(0, 120),
    reviewerRole:
      currentUser.role === 'kepala_sekolah' ? 'kepala_sekolah' : 'kurikulum',
    updatedAt: ts,
  };

  if (!existingSnap.exists()) {
    try {
      await setDoc(ref, {
        id: reviewId,
        targetType: payload.targetType,
        targetId: String(payload.targetId ?? '').slice(0, 128),
        ...commonData,
        createdAt: ts,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, commonData);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  return reviewId;
}

export async function deleteSupervisionReviewDoc(reviewId: string): Promise<void> {
  const cleanId = sanitizeId(reviewId, 'rev');
  const path = `supervisionReviews/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'supervisionReviews', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveSkDocumentDoc(
  payload: Omit<
    SkDocument,
    'id' | 'uploadedByUid' | 'uploadedByNama' | 'createdAt' | 'updatedAt'
  > & { id?: string },
  currentUser: UserAccount,
): Promise<string> {
  const uid = auth.currentUser?.uid ?? currentUser.id;
  if (!uid) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');
  }
  if (currentUser.role !== 'kurikulum') {
    throw new Error('Hanya Urusan Kurikulum yang dapat mengunggah atau mengubah SK/Surat Tugas.');
  }
  const cleanJudul = String(payload.judul ?? '').trim().slice(0, 200);
  if (!cleanJudul) {
    throw new Error('Judul dokumen SK/Surat Tugas wajib diisi.');
  }
  const cleanFileName = String(payload.fileName ?? '').trim().slice(0, 200);
  const cleanDataUrl = String(payload.fileDataUrl ?? '');
  const cleanSize = Math.round(Number(payload.fileSizeBytes ?? 0));
  if (!cleanFileName || !cleanDataUrl.startsWith('data:')) {
    throw new Error('File dokumen belum dipilih.');
  }
  if (cleanSize < 1 || cleanSize > 700000 || cleanDataUrl.length > 960000) {
    throw new Error('Ukuran file terlalu besar. Maksimal 650 KB agar dapat disimpan ke cloud.');
  }

  const targetEmails =
    payload.audienceType === 'selected'
      ? Array.from(
          new Set(
            (payload.targetEmails ?? [])
              .map((e) => String(e).trim().toLowerCase())
              .filter(Boolean),
          ),
        ).slice(0, 200)
      : [];
  const targetTeacherNames =
    payload.audienceType === 'selected'
      ? Array.from(
          new Set(
            (payload.targetTeacherNames ?? [])
              .map((n) => String(n).trim().slice(0, 120))
              .filter(Boolean),
          ),
        ).slice(0, 200)
      : [];

  if (payload.audienceType === 'selected' && targetEmails.length === 0) {
    throw new Error('Pilih minimal satu guru yang memiliki akun email aktif.');
  }

  const isCreate = !payload.id;
  const docId = isCreate ? sanitizeId(`sk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, 'sk') : sanitizeId(payload.id!, 'sk');
  const path = `skDocuments/${docId}`;
  const ref = doc(db, 'skDocuments', docId);
  const ts = serverTimestamp();

  const commonData = {
    judul: cleanJudul,
    nomorSk: String(payload.nomorSk ?? '').trim().slice(0, 120),
    kategori:
      payload.kategori === 'surat_tugas' || payload.kategori === 'lainnya'
        ? payload.kategori
        : 'sk_pembagian_tugas',
    tanggalSk: String(payload.tanggalSk ?? '').trim().slice(0, 20),
    tahunAjaran: String(payload.tahunAjaran ?? '').trim().slice(0, 30),
    semester: payload.semester === 'Genap' ? 'Genap' : 'Ganjil',
    keterangan: String(payload.keterangan ?? '').trim().slice(0, 1000),
    fileName: cleanFileName,
    mimeType: String(payload.mimeType || 'application/pdf').trim().slice(0, 140),
    fileSizeBytes: cleanSize,
    fileDataUrl: cleanDataUrl,
    audienceType: payload.audienceType === 'selected' ? 'selected' : 'all',
    targetEmails,
    targetTeacherNames,
    uploadedByNama: (currentUser.nama || 'Urusan Kurikulum').trim().slice(0, 120),
    updatedAt: ts,
  };

  if (isCreate) {
    try {
      await setDoc(ref, {
        id: docId,
        ...commonData,
        uploadedByUid: uid,
        createdAt: ts,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, commonData);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  return docId;
}

export async function deleteSkDocumentDoc(docId: string): Promise<void> {
  const cleanId = sanitizeId(docId, 'sk');
  const path = `skDocuments/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'skDocuments', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveActivityProgramDoc(
  payload: {
    id?: string;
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
  },
): Promise<string> {
  const isCreate = !payload.id;
  const docId = isCreate ? makeId('act') : sanitizeId(payload.id!, 'act');
  const path = `activityPrograms/${docId}`;
  const ref = doc(db, 'activityPrograms', docId);
  const cleanType: ActivityType =
    payload.type === 'ekstrakurikuler' ? 'ekstrakurikuler' : 'kokurikuler';
  const cleanNama = payload.nama.trim().slice(0, 120);
  if (!cleanNama) throw new Error('Nama kegiatan wajib diisi.');
  const ts = serverTimestamp();
  const commonData = {
    type: cleanType,
    nama: cleanNama,
    jadwal: payload.jadwal.trim().slice(0, 120),
    deskripsi: payload.deskripsi.trim().slice(0, 600),
    materiList: payload.materiList
      .map((m) => m.trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 80),
    teacherNames: payload.teacherNames
      .map((t) => t.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 30),
    teacherEmails: payload.teacherEmails
      .map((e) => e.trim().toLowerCase().slice(0, 160))
      .filter(Boolean)
      .slice(0, 30),
    studentIds: Array.from(
      new Set(
        payload.studentIds
          .map((s) => s.trim().slice(0, 128))
          .filter((s) => /^[a-zA-Z0-9_-]+$/.test(s)),
      ),
    ).slice(0, 1000),
    tahunAjaran: payload.tahunAjaran.trim().slice(0, 30),
    semester: payload.semester === 'Genap' ? 'Genap' : 'Ganjil',
    active: payload.active !== false,
    updatedAt: ts,
  };
  if (isCreate) {
    try {
      await setDoc(ref, { id: docId, ...commonData, createdAt: ts });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, commonData);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  return docId;
}

export async function deleteActivityProgramDoc(programId: string): Promise<void> {
  const cleanId = sanitizeId(programId, 'act');
  const path = `activityPrograms/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'activityPrograms', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveActivityAttendanceDoc(
  payload: {
    programId: string;
    programNama: string;
    type: ActivityType;
    tanggal: string;
    records: Record<string, ActivityAttendanceItem>;
  },
  currentUser: UserAccount,
): Promise<string> {
  const cleanProgramId = sanitizeId(payload.programId, 'act');
  const cleanDate = payload.tanggal.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Format tanggal tidak valid.');
  }
  const docId = sanitizeId(`${cleanProgramId}__${cleanDate}`, 'att');
  const path = `activityAttendances/${docId}`;
  const ref = doc(db, 'activityAttendances', docId);
  const uid = auth.currentUser?.uid || currentUser.id;

  const cleanRecords: Record<string, ActivityAttendanceItem> = {};
  let presentCount = 0;
  let izinCount = 0;
  let sakitCount = 0;
  let alpaCount = 0;

  for (const [sid, item] of Object.entries(payload.records).slice(0, 1000)) {
    if (!/^[a-zA-Z0-9_-]+$/.test(sid)) continue;
    const status: ActivityAttendanceStatus =
      item.status === 'I' || item.status === 'S' || item.status === 'A' ? item.status : 'H';
    if (status === 'H') presentCount += 1;
    else if (status === 'I') izinCount += 1;
    else if (status === 'S') sakitCount += 1;
    else alpaCount += 1;
    const note = (item.note ?? '').trim().slice(0, 200);
    cleanRecords[sid] = note ? { status, note } : { status };
  }

  try {
    await setDoc(ref, {
      id: docId,
      programId: cleanProgramId,
      programNama: payload.programNama.trim().slice(0, 120),
      type: payload.type === 'ekstrakurikuler' ? 'ekstrakurikuler' : 'kokurikuler',
      tanggal: cleanDate,
      records: cleanRecords,
      presentCount,
      izinCount,
      sakitCount,
      alpaCount,
      recordedByUid: uid,
      recordedByNama: currentUser.nama.trim().slice(0, 120) || 'Koordinator',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return docId;
}

export async function saveActivityJournalDoc(
  payload: {
    id?: string;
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
  },
  currentUser: UserAccount,
): Promise<string> {
  const isCreate = !payload.id;
  const docId = isCreate ? makeId('ajr') : sanitizeId(payload.id!, 'ajr');
  const path = `activityJournals/${docId}`;
  const ref = doc(db, 'activityJournals', docId);
  const uid = auth.currentUser?.uid || currentUser.id;
  const cleanDate = payload.tanggal.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Format tanggal tidak valid.');
  }
  const cleanMateri = payload.materi.trim().slice(0, 200);
  if (!cleanMateri) throw new Error('Materi kegiatan wajib diisi.');
  const fotoDataUrl = String(payload.fotoDataUrl ?? '').trim();
  if (fotoDataUrl.length > 220000) {
    throw new Error('Ukuran foto terlalu besar setelah dikompresi. Silakan pilih foto lain.');
  }
  if (fotoDataUrl && !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(fotoDataUrl)) {
    throw new Error('Format foto kegiatan harus berupa gambar JPG, PNG, atau WebP.');
  }
  const ts = serverTimestamp();

  const commonData = {
    programId: sanitizeId(payload.programId, 'act'),
    programNama: payload.programNama.trim().slice(0, 120),
    type: payload.type === 'ekstrakurikuler' ? 'ekstrakurikuler' : 'kokurikuler',
    tanggal: cleanDate,
    pertemuanKe: Math.max(1, Math.min(200, Math.round(Number(payload.pertemuanKe) || 1))),
    materi: cleanMateri,
    uraianKegiatan: payload.uraianKegiatan.trim().slice(0, 2000),
    tindakLanjut: payload.tindakLanjut.trim().slice(0, 1000),
    teacherNames: payload.teacherNames
      .map((t) => t.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 30),
    presentCount: Math.max(0, Math.min(1000, Math.round(Number(payload.presentCount) || 0))),
    izinCount: Math.max(0, Math.min(1000, Math.round(Number(payload.izinCount) || 0))),
    sakitCount: Math.max(0, Math.min(1000, Math.round(Number(payload.sakitCount) || 0))),
    alpaCount: Math.max(0, Math.min(1000, Math.round(Number(payload.alpaCount) || 0))),
    fotoDataUrl,
    updatedAt: ts,
  };

  if (isCreate) {
    try {
      await setDoc(ref, {
        id: docId,
        ...commonData,
        createdByUid: uid,
        createdByNama: currentUser.nama.trim().slice(0, 120) || 'Koordinator',
        createdAt: ts,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, commonData);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  return docId;
}

export async function deleteActivityJournalDoc(journalId: string): Promise<void> {
  const cleanId = sanitizeId(journalId, 'ajr');
  const path = `activityJournals/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'activityJournals', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function getAuthUid(): string | null {
  return auth.currentUser?.uid ?? null;
}
