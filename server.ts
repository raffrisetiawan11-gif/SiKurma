import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createInitialState } from './src/data/initialSeed.ts';
import { validateAndNormalizeDatabase } from './src/utils/backupValidation.ts';
import {
  backfillEmptySubjectsAndClasses,
  fillMissingAssessmentsForPairs,
} from './src/utils/defaultAssessments.ts';
import type {
  AssessmentColumn,
  Classroom,
  DatabaseState,
  KatrolLog,
  KatrolMethod,
  KatrolParams,
  RoleMode,
  SchoolConfig,
  Student,
  Subject,
  UserAccount,
} from './src/types/curriculum.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'sikurma-data')
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'kurikulum-db.json');
const USERS_FILE = path.join(DATA_DIR, 'kurikulum-users.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ENV_ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE ?? '').trim();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface StoredUser extends UserAccount {
  passwordHash: string;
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
  const cleanState: DatabaseState = { ...state };
  delete cleanState.users;
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(cleanState, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

function loadUsers(): StoredUser[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(USERS_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(USERS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredUser[]) : [];
  } catch (err) {
    console.error('Failed to load users:', err);
    return [];
  }
}

function saveUsers(nextUsers: StoredUser[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${USERS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(nextUsers, null, 2), 'utf-8');
  fs.renameSync(tmpFile, USERS_FILE);
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeUsername(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .slice(0, 40);
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,40}$/.test(username);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

interface TokenPayload {
  userId: string;
  username: string;
  role: RoleMode;
  exp: number;
}

function signToken(user: { id: string; username: string; role: RoleMode }): string {
  const payload: TokenPayload = {
    userId: user.id,
    username: user.username,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sigB64] = parts;
  if (!bodyB64 || !sigB64) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(bodyB64)
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;
    const payload = JSON.parse(
      Buffer.from(bodyB64, 'base64url').toString('utf-8'),
    ) as TokenPayload;
    if (!payload.userId || !payload.exp || payload.exp <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function toPublicUser(u: StoredUser): UserAccount {
  return {
    id: u.id,
    username: u.username,
    nama: u.nama,
    role: u.role,
    subjectIds: Array.isArray(u.subjectIds) ? u.subjectIds : [],
    waliClassId: u.waliClassId ?? '',
    active: u.active,
    createdAt: u.createdAt,
  };
}

let db: DatabaseState = loadDatabase();
if (backfillEmptySubjectsAndClasses(db, makeId) > 0) {
  saveDatabase(db);
}
let users: StoredUser[] = loadUsers();

interface AuthedRequest extends express.Request {
  authUser?: StoredUser;
  isEnvAdmin?: boolean;
}

function requireAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction,
): void {
  const authHeader = req.headers.authorization ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi login telah berakhir. Silakan masuk ulang.' });
    return;
  }

  if (payload.userId === 'env-admin' && ENV_ADMIN_PASSCODE) {
    req.authUser = {
      id: 'env-admin',
      username: payload.username || 'kurikulum',
      nama: db.config.wakaKurikulum || 'Urusan Kurikulum',
      role: 'kurikulum',
      subjectIds: [],
      waliClassId: '',
      active: true,
      createdAt: new Date(0).toISOString(),
      passwordHash: '',
    };
    req.isEnvAdmin = true;
    next();
    return;
  }

  const found = users.find((u) => u.id === payload.userId && u.active);
  if (!found) {
    res.status(401).json({ error: 'Akun pengguna tidak aktif atau tidak ditemukan.' });
    return;
  }
  req.authUser = found;
  next();
}

function requireKurikulum(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (!req.authUser || req.authUser.role !== 'kurikulum') {
    res.status(403).json({ error: 'Akses khusus akun Urusan Kurikulum.' });
    return;
  }
  next();
}

function canGuruEditSubject(user: StoredUser, subjectId: string): boolean {
  if (user.role === 'kurikulum') return true;
  return user.subjectIds.includes(subjectId);
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// Auth Endpoints (Public Status / Setup / Login)
app.get('/api/auth/status', (_req, res) => {
  const hasAdmin = users.some((u) => u.role === 'kurikulum' && u.active);
  res.json({
    initialized: hasAdmin || ENV_ADMIN_PASSCODE.length > 0,
    hasUsers: users.length > 0,
    envPasscodeConfigured: ENV_ADMIN_PASSCODE.length > 0,
  });
});

app.post('/api/auth/setup-admin', (req, res) => {
  const hasAdmin = users.some((u) => u.role === 'kurikulum' && u.active);
  if (hasAdmin || ENV_ADMIN_PASSCODE.length > 0) {
    res.status(403).json({
      error: 'Akun Urusan Kurikulum sudah diaktifkan. Silakan login.',
    });
    return;
  }
  const { username, nama, password } = (req.body ?? {}) as {
    username?: string;
    nama?: string;
    password?: string;
  };
  const cleanUser = normalizeUsername(username);
  const cleanNama = String(nama ?? '').trim().slice(0, 120);
  const rawPass = String(password ?? '');

  if (!isValidUsername(cleanUser)) {
    res.status(400).json({
      error: 'Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }
  if (!cleanNama) {
    res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
    return;
  }
  if (rawPass.length < 6) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }

  const newAdmin: StoredUser = {
    id: makeId('usr'),
    username: cleanUser,
    nama: cleanNama,
    role: 'kurikulum',
    subjectIds: [],
    waliClassId: '',
    active: true,
    createdAt: new Date().toISOString(),
    passwordHash: hashPassword(rawPass),
  };
  users.push(newAdmin);
  saveUsers(users);
  const token = signToken(newAdmin);
  res.status(201).json({ token, user: toPublicUser(newAdmin) });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = (req.body ?? {}) as {
    username?: string;
    password?: string;
  };
  const cleanUser = normalizeUsername(username);
  const rawPass = String(password ?? '');

  if (!cleanUser || !rawPass) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  // Optional env passcode override for Kurikulum admin
  if (
    ENV_ADMIN_PASSCODE &&
    constantTimeStringMatch(rawPass, ENV_ADMIN_PASSCODE)
  ) {
    const existingAdmin = users.find(
      (u) => u.username === cleanUser && u.role === 'kurikulum' && u.active,
    );
    if (existingAdmin) {
      const token = signToken(existingAdmin);
      res.json({ token, user: toPublicUser(existingAdmin) });
      return;
    }
    if (cleanUser === 'admin' || cleanUser === 'kurikulum') {
      const envUser: StoredUser = {
        id: 'env-admin',
        username: cleanUser,
        nama: db.config.wakaKurikulum || 'Urusan Kurikulum',
        role: 'kurikulum',
        subjectIds: [],
        waliClassId: '',
        active: true,
        createdAt: new Date().toISOString(),
        passwordHash: '',
      };
      const token = signToken(envUser);
      res.json({ token, user: toPublicUser(envUser) });
      return;
    }
  }

  const found = users.find((u) => u.username === cleanUser);
  if (!found || !found.active || !verifyPassword(rawPass, found.passwordHash)) {
    res.status(401).json({ error: 'Username atau password salah.' });
    return;
  }

  const token = signToken(found);
  res.json({ token, user: toPublicUser(found) });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: toPublicUser(req.authUser!) });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  if (req.isEnvAdmin) {
    res.status(400).json({
      error: 'Password mode Secrets diatur melalui pengaturan environment server.',
    });
    return;
  }
  const { currentPassword, newPassword } = (req.body ?? {}) as {
    currentPassword?: string;
    newPassword?: string;
  };
  if (!currentPassword || !verifyPassword(String(currentPassword), req.authUser!.passwordHash)) {
    res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
    return;
  }
  if (!newPassword || String(newPassword).length < 6) {
    res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
    return;
  }
  const idx = users.findIndex((u) => u.id === req.authUser!.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
  }
  users[idx] = {
    ...users[idx],
    passwordHash: hashPassword(String(newPassword)),
  };
  saveUsers(users);
  res.json({ ok: true });
});

// User Account Management (Kurikulum only)
app.get('/api/users', requireAuth, requireKurikulum, (_req, res) => {
  res.json(users.map(toPublicUser));
});

app.post('/api/users', requireAuth, requireKurikulum, (req, res) => {
  const { username, nama, password, role, subjectIds, waliClassId, active } =
    (req.body ?? {}) as {
      username?: string;
      nama?: string;
      password?: string;
      role?: RoleMode;
      subjectIds?: string[];
      waliClassId?: string;
      active?: boolean;
    };

  const cleanUser = normalizeUsername(username);
  const cleanNama = String(nama ?? '').trim().slice(0, 120);
  const rawPass = String(password ?? '');

  if (!isValidUsername(cleanUser)) {
    res.status(400).json({
      error: 'Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }
  if (users.some((u) => u.username === cleanUser)) {
    res.status(409).json({ error: 'Username sudah digunakan akun lain.' });
    return;
  }
  if (!cleanNama) {
    res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
    return;
  }
  if (rawPass.length < 6) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }

  const validSubjectIds = Array.isArray(subjectIds)
    ? subjectIds.filter((id) => db.subjects.some((s) => s.id === id))
    : [];
  const validWaliClassId =
    waliClassId && db.classes.some((c) => c.id === waliClassId) ? waliClassId : '';

  const created: StoredUser = {
    id: makeId('usr'),
    username: cleanUser,
    nama: cleanNama,
    role: role === 'kurikulum' ? 'kurikulum' : 'guru',
    subjectIds: validSubjectIds,
    waliClassId: validWaliClassId,
    active: active !== false,
    createdAt: new Date().toISOString(),
    passwordHash: hashPassword(rawPass),
  };
  users.push(created);
  saveUsers(users);
  res.status(201).json(toPublicUser(created));
});

app.put('/api/users/:id', requireAuth, requireKurikulum, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
    return;
  }
  const { username, nama, newPassword, role, subjectIds, waliClassId, active } =
    (req.body ?? {}) as {
      username?: string;
      nama?: string;
      newPassword?: string;
      role?: RoleMode;
      subjectIds?: string[];
      waliClassId?: string;
      active?: boolean;
    };

  const target = users[idx];
  const nextUsername =
    username !== undefined ? normalizeUsername(username) : target.username;
  if (!isValidUsername(nextUsername)) {
    res.status(400).json({
      error: 'Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }
  if (users.some((u) => u.id !== id && u.username === nextUsername)) {
    res.status(409).json({ error: 'Username sudah digunakan akun lain.' });
    return;
  }

  const nextRole: RoleMode =
    role === 'kurikulum' ? 'kurikulum' : role === 'guru' ? 'guru' : target.role;
  const nextActive = active !== undefined ? Boolean(active) : target.active;

  // Prevent locking out the last active Kurikulum admin
  const remainingActiveAdmins = users.filter(
    (u) =>
      u.id !== id &&
      u.role === 'kurikulum' &&
      u.active,
  ).length;
  if (
    !ENV_ADMIN_PASSCODE &&
    target.role === 'kurikulum' &&
    (nextRole !== 'kurikulum' || !nextActive) &&
    remainingActiveAdmins === 0
  ) {
    res.status(400).json({
      error: 'Minimal harus ada satu akun Urusan Kurikulum yang aktif.',
    });
    return;
  }
  if (req.authUser?.id === id && !nextActive) {
    res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun yang sedang dipakai.' });
    return;
  }

  let nextHash = target.passwordHash;
  if (newPassword !== undefined && String(newPassword).length > 0) {
    if (String(newPassword).length < 6) {
      res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
      return;
    }
    nextHash = hashPassword(String(newPassword));
  }

  users[idx] = {
    ...target,
    username: nextUsername,
    nama: nama !== undefined ? String(nama).trim().slice(0, 120) || target.nama : target.nama,
    role: nextRole,
    subjectIds:
      subjectIds !== undefined
        ? subjectIds.filter((sid) => db.subjects.some((s) => s.id === sid))
        : target.subjectIds,
    waliClassId:
      waliClassId !== undefined
        ? db.classes.some((c) => c.id === waliClassId)
          ? waliClassId
          : ''
        : target.waliClassId,
    active: nextActive,
    passwordHash: nextHash,
  };
  saveUsers(users);
  res.json(toPublicUser(users[idx]));
});

app.delete('/api/users/:id', requireAuth, requireKurikulum, (req: AuthedRequest, res) => {
  const { id } = req.params;
  if (req.authUser?.id === id) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }
  const target = users.find((u) => u.id === id);
  if (!target) {
    res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
    return;
  }
  const remainingAdmins = users.filter(
    (u) => u.id !== id && u.role === 'kurikulum' && u.active,
  ).length;
  if (!ENV_ADMIN_PASSCODE && target.role === 'kurikulum' && remainingAdmins === 0) {
    res.status(400).json({
      error: 'Tidak dapat menghapus satu-satunya akun Urusan Kurikulum.',
    });
    return;
  }
  users = users.filter((u) => u.id !== id);
  saveUsers(users);
  res.json({ ok: true });
});

app.get('/api/state', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    ...db,
    users: req.authUser?.role === 'kurikulum' ? users.map(toPublicUser) : [],
  });
});

app.put('/api/config', requireAuth, requireKurikulum, (req, res) => {
  const payload = req.body as Partial<SchoolConfig>;
  db.config = {
    ...db.config,
    namaSekolah: String(payload.namaSekolah ?? db.config.namaSekolah).trim().slice(0, 120),
    npsn: String(payload.npsn ?? db.config.npsn).trim().slice(0, 30),
    tahunAjaran: String(payload.tahunAjaran ?? db.config.tahunAjaran).trim().slice(0, 30),
    semester: payload.semester === 'Genap' ? 'Genap' : 'Ganjil',
    faseDefault: String(payload.faseDefault ?? db.config.faseDefault).trim().slice(0, 30),
    kepalaSekolah: String(payload.kepalaSekolah ?? db.config.kepalaSekolah).trim().slice(0, 120),
    nipKepalaSekolah:
      payload.nipKepalaSekolah !== undefined
        ? String(payload.nipKepalaSekolah).trim().slice(0, 40)
        : db.config.nipKepalaSekolah ?? '',
    wakaKurikulum: String(payload.wakaKurikulum ?? db.config.wakaKurikulum).trim().slice(0, 120),
    nipWakaKurikulum:
      payload.nipWakaKurikulum !== undefined
        ? String(payload.nipWakaKurikulum).trim().slice(0, 40)
        : db.config.nipWakaKurikulum ?? '',
    kota:
      payload.kota !== undefined
        ? String(payload.kota).trim().slice(0, 80)
        : db.config.kota,
    tanggalRaporPts:
      payload.tanggalRaporPts !== undefined
        ? String(payload.tanggalRaporPts).trim().slice(0, 40)
        : db.config.tanggalRaporPts,
  };
  saveDatabase(db);
  res.json(db.config);
});

// Classes CRUD (Kurikulum only)
app.post('/api/classes', requireAuth, requireKurikulum, (req, res) => {
  const { nama, tingkat, fase, waliKelas, nipWaliKelas } = req.body as Partial<Classroom>;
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
    nipWaliKelas: String(nipWaliKelas ?? '').trim().slice(0, 40),
  };
  db.classes.push(item);
  fillMissingAssessmentsForPairs(db, makeId, { classId: item.id });
  saveDatabase(db);
  res.status(201).json(item);
});

app.put('/api/classes/:id', requireAuth, requireKurikulum, (req, res) => {
  const { id } = req.params;
  const idx = db.classes.findIndex((c) => c.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Kelas tidak ditemukan.' });
    return;
  }
  const { nama, tingkat, fase, waliKelas, nipWaliKelas } = req.body as Partial<Classroom>;
  db.classes[idx] = {
    ...db.classes[idx],
    nama: nama !== undefined ? nama.trim().slice(0, 40) : db.classes[idx].nama,
    tingkat: tingkat !== undefined ? tingkat.trim().slice(0, 20) : db.classes[idx].tingkat,
    fase: fase !== undefined ? fase.trim().slice(0, 30) : db.classes[idx].fase,
    waliKelas: waliKelas !== undefined ? waliKelas.trim().slice(0, 100) : db.classes[idx].waliKelas,
    nipWaliKelas:
      nipWaliKelas !== undefined
        ? String(nipWaliKelas).trim().slice(0, 40)
        : db.classes[idx].nipWaliKelas ?? '',
  };
  saveDatabase(db);
  res.json(db.classes[idx]);
});

app.delete('/api/classes/:id', requireAuth, requireKurikulum, (req, res) => {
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

// Students CRUD + Bulk Import (Kurikulum only)
app.post('/api/students', requireAuth, requireKurikulum, (req, res) => {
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

app.post('/api/students/bulk', requireAuth, requireKurikulum, (req, res) => {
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

  if (createdClassesCount > 0) {
    fillMissingAssessmentsForPairs(db, makeId);
  }

  saveDatabase(db);
  res.status(201).json({
    created,
    createdCount: created.length,
    skippedCount,
    createdClassesCount,
  });
});

app.put('/api/students/:id', requireAuth, requireKurikulum, (req, res) => {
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

app.delete('/api/students/:id', requireAuth, requireKurikulum, (req, res) => {
  const { id } = req.params;
  db.students = db.students.filter((s) => s.id !== id);
  db.grades = db.grades.filter((g) => g.studentId !== id);
  saveDatabase(db);
  res.json({ ok: true });
});

// Subjects CRUD (Kurikulum only)
app.post('/api/subjects', requireAuth, requireKurikulum, (req, res) => {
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
    bobotSumatifTengah: Math.max(0, Math.min(100, Number(body.bobotSumatifTengah ?? 0))),
    bobotSumatifAkhir: Math.max(0, Math.min(100, Number(body.bobotSumatifAkhir ?? 30))),
    submittedClassIds: [],
  };
  db.subjects.push(item);
  fillMissingAssessmentsForPairs(db, makeId, { subjectId: item.id });
  saveDatabase(db);
  res.status(201).json(item);
});

app.put('/api/subjects/reorder', requireAuth, requireKurikulum, (req, res) => {
  const { orderedIds } = req.body as { orderedIds?: string[] };
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    res.status(400).json({ error: 'Urutan mata pelajaran tidak valid.' });
    return;
  }
  const byId = new Map(db.subjects.map((s) => [s.id, s]));
  const reordered: Subject[] = [];
  const seen = new Set<string>();
  for (const id of orderedIds) {
    const found = byId.get(id);
    if (found && !seen.has(id)) {
      reordered.push(found);
      seen.add(id);
    }
  }
  for (const existing of db.subjects) {
    if (!seen.has(existing.id)) {
      reordered.push(existing);
    }
  }
  db.subjects = reordered;
  saveDatabase(db);
  res.json(db.subjects);
});

app.put('/api/subjects/:id', requireAuth, requireKurikulum, (req, res) => {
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
    bobotSumatifTengah: body.bobotSumatifTengah !== undefined ? Math.max(0, Math.min(100, Number(body.bobotSumatifTengah))) : db.subjects[idx].bobotSumatifTengah,
    bobotSumatifAkhir: body.bobotSumatifAkhir !== undefined ? Math.max(0, Math.min(100, Number(body.bobotSumatifAkhir))) : db.subjects[idx].bobotSumatifAkhir,
  };
  saveDatabase(db);
  res.json(db.subjects[idx]);
});

app.delete('/api/subjects/:id', requireAuth, requireKurikulum, (req, res) => {
  const { id } = req.params;
  db.subjects = db.subjects.filter((s) => s.id !== id);
  db.assessments = db.assessments.filter((a) => a.subjectId !== id);
  db.grades = db.grades.filter((g) => g.subjectId !== id);
  saveDatabase(db);
  res.json({ ok: true });
});

app.post('/api/subjects/:id/submit', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  if (!canGuruEditSubject(req.authUser!, id)) {
    res.status(403).json({
      error: 'Anda tidak memiliki akses setor nilai untuk mata pelajaran ini.',
    });
    return;
  }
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
app.post('/api/assessments/apply-template', requireAuth, (req: AuthedRequest, res) => {
  const { classId, subjectId, applyAllEmpty } = (req.body ?? {}) as {
    classId?: string;
    subjectId?: string;
    applyAllEmpty?: boolean;
  };
  if (req.authUser!.role === 'guru') {
    if (applyAllEmpty || !subjectId || !canGuruEditSubject(req.authUser!, subjectId)) {
      res.status(403).json({
        error: 'Anda hanya dapat membuat komponen penilaian untuk mata pelajaran yang diampu.',
      });
      return;
    }
  }
  const createdCount = fillMissingAssessmentsForPairs(
    db,
    makeId,
    applyAllEmpty ? undefined : { classId, subjectId },
  );
  if (createdCount > 0) {
    saveDatabase(db);
  }
  res.json({ ok: true, createdCount });
});

app.post('/api/assessments', requireAuth, (req: AuthedRequest, res) => {
  const body = req.body as Partial<AssessmentColumn> & {
    applyToAllClasses?: boolean;
  };
  if (!body.subjectId || !body.classId || !body.nama || !body.nama.trim()) {
    res.status(400).json({ error: 'Data komponen penilaian tidak lengkap.' });
    return;
  }
  if (!canGuruEditSubject(req.authUser!, body.subjectId)) {
    res.status(403).json({
      error: 'Anda tidak memiliki akses menambah asesmen pada mata pelajaran ini.',
    });
    return;
  }
  const jenis =
    body.jenis === 'formatif' ||
    body.jenis === 'sumatif_lm' ||
    body.jenis === 'sumatif_tengah' ||
    body.jenis === 'sumatif_akhir'
      ? body.jenis
      : 'formatif';

  const targetClassIds = body.applyToAllClasses
    ? db.classes.map((c) => c.id)
    : [body.classId];

  const cleanNama = body.nama.trim().slice(0, 60);
  const cleanDesc = String(body.deskripsiTp ?? body.nama).trim().slice(0, 140);
  const cleanDate = String(body.tanggal ?? new Date().toISOString().slice(0, 10));

  let firstItem: AssessmentColumn | null = null;
  for (const cid of targetClassIds) {
    const alreadyExists =
      body.applyToAllClasses &&
      db.assessments.some(
        (a) =>
          a.classId === cid &&
          a.subjectId === body.subjectId &&
          a.jenis === jenis &&
          a.nama.trim().toLowerCase() === cleanNama.toLowerCase(),
      );
    if (alreadyExists) continue;

    const item: AssessmentColumn = {
      id: makeId('as'),
      subjectId: body.subjectId,
      classId: cid,
      jenis,
      nama: cleanNama,
      deskripsiTp: cleanDesc,
      tanggal: cleanDate,
    };
    db.assessments.push(item);
    if (!firstItem) firstItem = item;
  }

  saveDatabase(db);
  res.status(201).json(firstItem);
});

app.put('/api/assessments/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const idx = db.assessments.findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Komponen penilaian tidak ditemukan.' });
    return;
  }
  if (!canGuruEditSubject(req.authUser!, db.assessments[idx].subjectId)) {
    res.status(403).json({
      error: 'Anda tidak memiliki akses mengubah asesmen mata pelajaran ini.',
    });
    return;
  }
  const body = req.body as Partial<AssessmentColumn>;
  db.assessments[idx] = {
    ...db.assessments[idx],
    nama: body.nama !== undefined ? body.nama.trim().slice(0, 60) : db.assessments[idx].nama,
    deskripsiTp: body.deskripsiTp !== undefined ? body.deskripsiTp.trim().slice(0, 140) : db.assessments[idx].deskripsiTp,
    jenis:
      body.jenis === 'formatif' ||
      body.jenis === 'sumatif_lm' ||
      body.jenis === 'sumatif_tengah' ||
      body.jenis === 'sumatif_akhir'
        ? body.jenis
        : db.assessments[idx].jenis,
    tanggal: body.tanggal !== undefined ? String(body.tanggal) : db.assessments[idx].tanggal,
  };
  saveDatabase(db);
  res.json(db.assessments[idx]);
});

app.delete('/api/assessments/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const target = db.assessments.find((a) => a.id === id);
  if (!target) {
    res.status(404).json({ error: 'Komponen penilaian tidak ditemukan.' });
    return;
  }
  if (!canGuruEditSubject(req.authUser!, target.subjectId)) {
    res.status(403).json({
      error: 'Anda tidak memiliki akses menghapus asesmen mata pelajaran ini.',
    });
    return;
  }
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
app.put('/api/grades/batch', requireAuth, (req: AuthedRequest, res) => {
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
  if (!canGuruEditSubject(req.authUser!, subjectId)) {
    res.status(403).json({
      error: 'Anda hanya dapat mengisi nilai untuk mata pelajaran yang diampu.',
    });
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

// Apply Katrol Nilai (Kurikulum only)
app.post('/api/katrol/apply', requireAuth, requireKurikulum, (req, res) => {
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

app.post('/api/katrol/reset', requireAuth, requireKurikulum, (req, res) => {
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

app.put('/api/pts-meta/batch', requireAuth, (req: AuthedRequest, res) => {
  const { records } = (req.body ?? {}) as {
    records?: Array<{
      studentId: string;
      sakit?: number;
      izin?: number;
      alpha?: number;
      catatanWali?: string;
    }>;
  };
  if (!Array.isArray(records)) {
    res.status(400).json({ error: 'Payload absensi tidak valid.' });
    return;
  }
  if (req.authUser!.role === 'guru') {
    if (!req.authUser!.waliClassId) {
      res.status(403).json({
        error: 'Hanya Urusan Kurikulum atau Wali Kelas yang dapat mengubah absensi siswa.',
      });
      return;
    }
    const allowedIds = new Set(
      db.students
        .filter((s) => s.classId === req.authUser!.waliClassId)
        .map((s) => s.id),
    );
    const hasUnauthorized = records.some(
      (r) => r?.studentId && !allowedIds.has(r.studentId),
    );
    if (hasUnauthorized) {
      res.status(403).json({
        error: 'Anda hanya dapat mengubah absensi untuk kelas perwalian Anda.',
      });
      return;
    }
  }
  if (!db.ptsMeta) {
    db.ptsMeta = {};
  }
  let updatedCount = 0;
  for (const item of records) {
    if (!item || !item.studentId) continue;
    db.ptsMeta[item.studentId] = {
      sakit: Math.max(0, Math.min(365, Math.round(Number(item.sakit ?? 0)) || 0)),
      izin: Math.max(0, Math.min(365, Math.round(Number(item.izin ?? 0)) || 0)),
      alpha: Math.max(0, Math.min(365, Math.round(Number(item.alpha ?? 0)) || 0)),
      catatanWali: String(item.catatanWali ?? '').trim().slice(0, 600),
    };
    updatedCount += 1;
  }
  saveDatabase(db);
  res.json({ ok: true, updatedCount });
});

app.put('/api/pts-meta/:studentId', requireAuth, (req: AuthedRequest, res) => {
  const { studentId } = req.params;
  if (!studentId) {
    res.status(400).json({ error: 'Siswa wajib dipilih.' });
    return;
  }
  if (req.authUser!.role === 'guru') {
    const stu = db.students.find((s) => s.id === studentId);
    if (!req.authUser!.waliClassId || !stu || stu.classId !== req.authUser!.waliClassId) {
      res.status(403).json({
        error: 'Anda hanya dapat mengubah absensi untuk kelas perwalian Anda.',
      });
      return;
    }
  }
  const body = req.body as {
    sakit?: number;
    izin?: number;
    alpha?: number;
    catatanWali?: string;
  };
  if (!db.ptsMeta) {
    db.ptsMeta = {};
  }
  const entry = {
    sakit: Math.max(0, Math.min(365, Math.round(Number(body.sakit ?? 0)) || 0)),
    izin: Math.max(0, Math.min(365, Math.round(Number(body.izin ?? 0)) || 0)),
    alpha: Math.max(0, Math.min(365, Math.round(Number(body.alpha ?? 0)) || 0)),
    catatanWali: String(body.catatanWali ?? '').trim().slice(0, 600),
  };
  db.ptsMeta[studentId] = entry;
  saveDatabase(db);
  res.json(entry);
});

app.post('/api/restore', requireAuth, requireKurikulum, (req, res) => {
  try {
    const restored = validateAndNormalizeDatabase(req.body);
    db = restored;
    saveDatabase(db);
    res.json({
      ok: true,
      counts: {
        classes: db.classes.length,
        students: db.students.length,
        subjects: db.subjects.length,
        grades: db.grades.length,
      },
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'File backup tidak valid.',
    });
  }
});

app.get('/api/bootstrap-db', async (req, res) => {
  try {
    const authHeader = req.headers.authorization ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token Firebase diperlukan.' });
      return;
    }
    const idToken = authHeader.slice(7).trim();
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) {
      res.status(404).json({ error: 'Konfigurasi Firebase tidak ditemukan.' });
      return;
    }
    const fbCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
      apiKey?: string;
    };
    if (!fbCfg.apiKey) {
      res.status(500).json({ error: 'API key Firebase tidak tersedia.' });
      return;
    }
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbCfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Token Firebase tidak valid.' });
      return;
    }
    const verifyData = (await verifyRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const fbUser = verifyData.users?.[0];
    if (
      !fbUser?.emailVerified ||
      fbUser.email?.toLowerCase() !== 'raffri.setiawan11@guru.smp.belajar.id'
    ) {
      res.status(403).json({ error: 'Hanya admin utama yang dapat melakukan migrasi awal.' });
      return;
    }
    const normalized = validateAndNormalizeDatabase(db);
    res.json(normalized);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal membaca data migrasi.',
    });
  }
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
