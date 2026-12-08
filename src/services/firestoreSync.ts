import type { User as FirebaseUser } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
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
  AssessmentColumn,
  Classroom,
  DatabaseState,
  GradeRecord,
  KatrolLog,
  KatrolMethod,
  KatrolParams,
  PtsStudentMeta,
  RoleMode,
  SchoolConfig,
  Student,
  Subject,
  UserAccount,
} from '../types/curriculum.ts';
import { validateAndNormalizeDatabase } from '../utils/backupValidation.ts';
import {
  backfillEmptySubjectsAndClasses,
  fillMissingAssessmentsForPairs,
} from '../utils/defaultAssessments.ts';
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
  waliClassId: string;
  active: boolean;
}

interface StaffDirectoryEntry {
  id: string;
  email: string;
  nama: string;
  nip?: string;
  role: RoleMode;
  subjectIds: string[];
  waliClassId: string;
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

  const cleanInviteSubjects = Array.isArray(invite.subjectIds)
    ? invite.subjectIds.slice(0, 50)
    : [];
  const cleanWaliClassId = String(invite.waliClassId ?? '').slice(0, 128);
  const cleanNama =
    String(invite.nama || firebaseUser.displayName || emailLower.split('@')[0])
      .trim()
      .slice(0, 120) || 'Guru';
  const rawInviteNip = typeof invite.nip === 'string' ? invite.nip.slice(0, 40) : '';
  const cleanRole: RoleMode = invite.role === 'kurikulum' ? 'kurikulum' : 'guru';

  if (!profileSnap.exists()) {
    try {
      await setDoc(profileRef, {
        uid,
        email: emailLower,
        nama: cleanNama,
        nip: rawInviteNip,
        role: cleanRole,
        subjectIds: cleanInviteSubjects,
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
    const needsSync =
      existing.nama !== cleanNama ||
      existingNip !== rawInviteNip ||
      existing.role !== cleanRole ||
      existing.waliClassId !== cleanWaliClassId ||
      existing.active !== invite.active ||
      !sameStringArray(
        Array.isArray(existing.subjectIds) ? existing.subjectIds : [],
        cleanInviteSubjects,
      );
    if (needsSync) {
      try {
        await updateDoc(profileRef, {
          nama: cleanNama,
          nip: rawInviteNip,
          role: cleanRole,
          subjectIds: cleanInviteSubjects,
          waliClassId: cleanWaliClassId,
          active: invite.active,
          updatedAt: serverTimestamp(),
        });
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
      subjectIds: cleanInviteSubjects,
      waliClassId: cleanWaliClassId,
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
  let configData: SchoolConfig | null = null;
  let catalogLoaded = false;
  let classesMap: Record<string, Classroom> = {};
  let subjectsMap: Record<string, Subject> = {};
  let subjectOrder: string[] = [];
  let katrolLogs: KatrolLog[] = [];
  let staffList: UserAccount[] = [];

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
  const subjectSubs = new Map<string, Unsubscribe>();
  const gradeSubs = new Map<string, Unsubscribe>();
  const rootSubs: Unsubscribe[] = [];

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
    const classes = Object.values(classesMap);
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

  if (currentUser.role === 'kurikulum') {
    rootSubs.push(
      onSnapshot(
        doc(db, 'schoolStaff', 'directory'),
        (snap) => {
          if (snap.exists()) {
            const items = (snap.data().items ?? {}) as Record<string, StaffDirectoryEntry>;
            staffList = Object.values(items)
              .map((entry) => ({
                id: entry.id,
                username: entry.email.split('@')[0] || entry.id.slice(0, 12),
                email: entry.email,
                nama: entry.nama,
                nip: sanitizeNip(entry.nip),
                role: entry.role,
                subjectIds: Array.isArray(entry.subjectIds) ? entry.subjectIds : [],
                waliClassId: entry.waliClassId ?? '',
                active: Boolean(entry.active),
                claimedUid: entry.claimedUid ?? null,
                createdAt: entry.createdAt || new Date().toISOString(),
              }))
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
          onUserChange({
            ...currentUser,
            nama: inv.nama,
            nip: sanitizeNip(inv.nip),
            role: inv.role === 'kurikulum' ? 'kurikulum' : 'guru',
            subjectIds: Array.isArray(inv.subjectIds) ? inv.subjectIds : [],
            waliClassId: inv.waliClassId ?? '',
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
    subjectSubs.forEach((u) => u());
    gradeSubs.forEach((u) => u());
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
    classes: [...currentDb.classes, item],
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
      classes: workingClasses,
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

  const batch = writeBatch(db);
  const ts = serverTimestamp();

  batch.set(gradeRef, {
    classId: payload.classId,
    subjectId: payload.subjectId,
    records: recordsMap,
    katrolScores: katrolMap,
    updatedAt: ts,
  });

  batch.set(doc(db, 'school', 'katrolLogs'), {
    items: [log, ...(currentDb.katrolLogs ?? [])].slice(0, 50),
    updatedAt: ts,
  });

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
    waliClassId: string;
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
  const cleanRole: RoleMode = payload.role === 'kurikulum' ? 'kurikulum' : 'guru';
  const cleanSubjects = cleanRole === 'guru' ? payload.subjectIds.slice(0, 50) : [];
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
    waliClassId: cleanWali,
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
    waliClassId: cleanWali,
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
      if (assigned || sameName) {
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
    waliClassId?: string;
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
    payload.role === 'kurikulum' ? 'kurikulum' : payload.role === 'guru' ? 'guru' : target.role;
  const cleanSubjects =
    cleanRole === 'guru'
      ? (payload.subjectIds !== undefined ? payload.subjectIds : target.subjectIds).slice(0, 50)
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

  currentItems[inviteId] = {
    id: inviteId,
    email: emailLower,
    nama: cleanNama,
    nip: cleanNip,
    role: cleanRole,
    subjectIds: cleanSubjects,
    waliClassId: cleanWali,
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
    waliClassId: cleanWali,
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
      const matchesIdentity =
        (Boolean(nextNameKey) && subNameKey === nextNameKey) ||
        (identityChanged && Boolean(prevNameKey) && subNameKey === prevNameKey);

      if (assigned || matchesIdentity) {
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

export function getAuthUid(): string | null {
  return auth.currentUser?.uid ?? null;
}
