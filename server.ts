import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import firebaseAppletConfig from './firebase-applet-config.json' with { type: 'json' };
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
    kopInstansi1:
      payload.kopInstansi1 !== undefined
        ? String(payload.kopInstansi1).trim().slice(0, 140)
        : db.config.kopInstansi1 ?? '',
    kopInstansi2:
      payload.kopInstansi2 !== undefined
        ? String(payload.kopInstansi2).trim().slice(0, 140)
        : db.config.kopInstansi2 ?? '',
    kopAlamat:
      payload.kopAlamat !== undefined
        ? String(payload.kopAlamat).trim().slice(0, 220)
        : db.config.kopAlamat ?? '',
    kopKontak:
      payload.kopKontak !== undefined
        ? String(payload.kopKontak).trim().slice(0, 180)
        : db.config.kopKontak ?? '',
    logoDinasDataUrl:
      payload.logoDinasDataUrl !== undefined
        ? (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(String(payload.logoDinasDataUrl).trim()) &&
          String(payload.logoDinasDataUrl).trim().length <= 180000
            ? String(payload.logoDinasDataUrl).trim()
            : '')
        : db.config.logoDinasDataUrl ?? '',
    logoSekolahDataUrl:
      payload.logoSekolahDataUrl !== undefined
        ? (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(String(payload.logoSekolahDataUrl).trim()) &&
          String(payload.logoSekolahDataUrl).trim().length <= 180000
            ? String(payload.logoSekolahDataUrl).trim()
            : '')
        : db.config.logoSekolahDataUrl ?? '',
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

interface VerifiedFirebaseUser {
  email: string;
  localId?: string;
}

async function verifyFirebaseBearerToken(
  req: express.Request,
  res: express.Response,
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token otentikasi Firebase diperlukan. Silakan masuk ulang.' });
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Token otentikasi Firebase kosong.' });
    return null;
  }

  const fbApiKey =
    typeof firebaseAppletConfig?.apiKey === 'string' && firebaseAppletConfig.apiKey
      ? firebaseAppletConfig.apiKey
      : (() => {
          const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
          if (!fs.existsSync(cfgPath)) return '';
          const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
            apiKey?: string;
          };
          return parsed.apiKey ?? '';
        })();
  if (!fbApiKey) {
    res.status(500).json({ error: 'API key Firebase tidak tersedia.' });
    return null;
  }
  const fbCfg = { apiKey: fbApiKey };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let verifyRes: Response;
  try {
    verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbCfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      },
    );
  } catch (err) {
    console.error('Firebase token lookup network error:', err);
    res.status(503).json({
      error: 'Gagal memverifikasi sesi login ke server otentikasi. Silakan coba lagi.',
    });
    return null;
  } finally {
    clearTimeout(timer);
  }

  if (!verifyRes.ok) {
    const errBody = await verifyRes.text().catch(() => '');
    console.warn('Firebase token lookup rejected:', verifyRes.status, errBody.slice(0, 180));
    res.status(401).json({ error: 'Sesi Firebase tidak valid atau telah berakhir. Silakan masuk ulang.' });
    return null;
  }
  const verifyData = (await verifyRes.json()) as {
    users?: Array<{ email?: string; emailVerified?: boolean; localId?: string }>;
  };
  const fbUser = verifyData.users?.[0];
  if (!fbUser?.emailVerified || !fbUser.email) {
    res.status(403).json({ error: 'Email akun Google belum terverifikasi.' });
    return null;
  }
  return {
    email: fbUser.email.toLowerCase(),
    localId: fbUser.localId,
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi pada environment server. Silakan periksa secret GEMINI_API_KEY di panel Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function cleanPromptText(val: unknown, maxLen = 200): string {
  return String(val ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

let hydrogenDegradedUntil = 0;

function extractCleanJsonText(rawText: string): string {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const firstBracket = cleaned.indexOf('[');
  const startCandidates = [firstBrace, firstBracket].filter((i) => i >= 0);
  if (startCandidates.length > 0) {
    const start = Math.min(...startCandidates);
    const openChar = cleaned[start];
    const closeChar = openChar === '{' ? '}' : ']';
    const end = cleaned.lastIndexOf(closeChar);
    if (end > start) {
      cleaned = cleaned.slice(start, end + 1);
    }
  }
  return cleaned;
}

class GeminiRouteError extends Error {
  httpStatus: number;
  constructor(httpStatus: number, message: string) {
    super(message);
    this.name = 'GeminiRouteError';
    this.httpStatus = httpStatus;
  }
}

function getUpstreamErrorDetails(err: unknown): {
  status?: number;
  message: string;
} {
  if (typeof err === 'object' && err !== null) {
    const rec = err as {
      status?: unknown;
      statusCode?: unknown;
      code?: unknown;
      error?: { code?: unknown; status?: unknown; message?: unknown };
    };
    const maybeStatus =
      rec.status ?? rec.statusCode ?? rec.error?.code ?? rec.error?.status;
    const status = typeof maybeStatus === 'number' ? maybeStatus : undefined;
    const message =
      err instanceof Error
        ? err.message
        : typeof rec.error?.message === 'string'
          ? rec.error.message
          : String(err);
    return { status, message };
  }
  return { message: String(err ?? '') };
}

function isModelNotFoundError(err: unknown): boolean {
  const { status, message } = getUpstreamErrorDetails(err);
  const lower = message.toLowerCase();
  return (
    status === 404 ||
    lower.includes('not_found') ||
    lower.includes('was not found') ||
    lower.includes('status: 404') ||
    lower.includes('(404)')
  );
}

function mapGeminiError(err: unknown): GeminiRouteError {
  if (err instanceof GeminiRouteError) return err;
  const { status, message } = getUpstreamErrorDetails(err);
  const lower = message.toLowerCase();

  if (
    status === 400 &&
    (lower.includes('api_key_invalid') || lower.includes('api key not valid'))
  ) {
    return new GeminiRouteError(
      403,
      'API Key Gemini tidak valid. Silakan periksa GEMINI_API_KEY di panel Settings > Secrets.',
    );
  }
  if (status === 403 || lower.includes('permission_denied')) {
    return new GeminiRouteError(
      403,
      'Akses Gemini API ditolak (PERMISSION_DENIED). Periksa kunci API pada panel Settings > Secrets.',
    );
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new GeminiRouteError(
      429,
      'Kuota permintaan Gemini API sedang penuh (RESOURCE_EXHAUSTED). Tunggu beberapa saat atau gunakan kunci API berbayar di Settings > Secrets.',
    );
  }
  if (isModelNotFoundError(err)) {
    return new GeminiRouteError(
      502,
      'Model Gemini yang diminta sementara tidak tersedia. Silakan coba lagi.',
    );
  }
  if (
    status === 503 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return new GeminiRouteError(
      503,
      'Layanan Gemini AI sedang mengalami lonjakan trafik sementara (503). Silakan klik ulang beberapa detik lagi.',
    );
  }
  if (lower.includes('timeout') || lower.includes('waktu habis')) {
    return new GeminiRouteError(
      504,
      'Permintaan ke Gemini AI melebihi batas waktu tunggu. Silakan coba lagi atau pilih cakupan per kelas.',
    );
  }
  if (lower.includes('gemini_api_key')) {
    return new GeminiRouteError(500, message);
  }
  return new GeminiRouteError(
    502,
    message || 'Gagal menghubungi layanan Gemini AI.',
  );
}

function isTransientGeminiFailure(err: unknown): boolean {
  const { status, message } = getUpstreamErrorDetails(err);
  const lower = message.toLowerCase();
  if (status === 400 || status === 401 || status === 403) {
    return false;
  }
  if (isModelNotFoundError(err)) {
    return false;
  }
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return (
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('timeout') ||
    lower.includes('waktu habis') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('json') ||
    lower.includes('kosong')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMsg: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMsg)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateGeminiJsonWithResilience<T>(params: {
  ai: GoogleGenAI;
  prompt: string;
  responseSchema: Record<string, unknown>;
  preferFast?: boolean;
  hydrogenTimeoutMs?: number;
}): Promise<T> {
  const { ai, prompt, responseSchema, preferFast = false, hydrogenTimeoutMs = 60_000 } = params;
  const hydrogenRecentlyDegraded = Date.now() < hydrogenDegradedUntil;
  const modelPlan: Array<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'> =
    preferFast && !hydrogenRecentlyDegraded
      ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-hydrogen']
      : ['gemini-4-hydrogen', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

  let lastError: unknown;

  for (let i = 0; i < modelPlan.length; i += 1) {
    const model = modelPlan[i];
    const timeoutMs = model === 'gemini-4-hydrogen' ? hydrogenTimeoutMs : 40_000;

    try {
      const config: {
        thinkingConfig?: { thinkingLevel: ThinkingLevel };
        responseMimeType: string;
        responseSchema: Record<string, unknown>;
      } = {
        responseMimeType: 'application/json',
        responseSchema,
      };
      if (model === 'gemini-4-hydrogen') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: prompt,
          config,
        }),
        timeoutMs,
        `Waktu tunggu Gemini (${model}) habis setelah ${Math.round(timeoutMs / 1000)} detik.`,
      );

      const finishReason = response.candidates?.[0]?.finishReason;
      const rawText = response.text?.trim() ?? '';
      if (!rawText) {
        throw new Error(`Gemini (${model}) mengembalikan respons kosong.`);
      }
      if (finishReason === 'MAX_TOKENS') {
        throw new Error(`Respons JSON Gemini (${model}) terpotong batas token.`);
      }

      const cleanedJson = extractCleanJsonText(rawText);
      const parsedObj = JSON.parse(cleanedJson) as unknown;
      if (typeof parsedObj !== 'object' || parsedObj === null || Array.isArray(parsedObj)) {
        throw new Error(`Format JSON Gemini (${model}) tidak valid.`);
      }
      return parsedObj as T;
    } catch (err) {
      lastError = err;
      const { status, message } = getUpstreamErrorDetails(err);
      console.warn(
        `Gemini attempt ${i + 1}/${modelPlan.length} (${model}) failed:`,
        status ?? '',
        message.slice(0, 220),
      );

      if (model === 'gemini-4-hydrogen' && isTransientGeminiFailure(err)) {
        hydrogenDegradedUntil = Date.now() + 60_000;
      }

      const hasMoreAttempts = i < modelPlan.length - 1;
      const canRetryModel =
        hasMoreAttempts &&
        (isTransientGeminiFailure(err) || isModelNotFoundError(err));

      if (!canRetryModel) {
        throw mapGeminiError(err);
      }

      await sleep(750 * (i + 1));
    }
  }

  throw mapGeminiError(lastError);
}

app.get('/api/bootstrap-db', async (req, res) => {
  try {
    const fbUser = await verifyFirebaseBearerToken(req, res);
    if (!fbUser) return;
    if (fbUser.email !== 'raffri.setiawan11@guru.smp.belajar.id') {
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

// =============================================================================
// Server-Side Gemini AI Endpoints (Kurikulum Merdeka Fase D)
// =============================================================================

app.post('/api/ai/generate-tp', async (req, res) => {
  try {
    const fbUser = await verifyFirebaseBearerToken(req, res);
    if (!fbUser) return;

    const body = (req.body ?? {}) as {
      tingkatKelas?: string;
      subjectName?: string;
      semester?: string;
      tahunAjaran?: string;
    };

    const tingkatRaw = cleanPromptText(body.tingkatKelas, 10);
    const tingkat =
      tingkatRaw === '8' || tingkatRaw === 'VIII'
        ? '8'
        : tingkatRaw === '9' || tingkatRaw === 'IX'
          ? '9'
          : '7';
    const subjectName = cleanPromptText(body.subjectName, 120);
    const semester = cleanPromptText(body.semester, 20) === 'Genap' ? 'Genap' : 'Ganjil';
    const tahunAjaran = cleanPromptText(body.tahunAjaran, 30) || '2026/2027';

    if (!subjectName) {
      res.status(400).json({ error: 'Nama mata pelajaran wajib diisi.' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = `Anda adalah pakar pengembang Kurikulum Merdeka SMP (Fase D) Kemendikbudristek terbaru (BSKAP No. 032/H/KR/2024).
Susunlah daftar 6 (enam) Tujuan Pembelajaran (TP) dan Topik Materi Pokok paling esensial untuk:
- Jenjang/Fase: SMP Kelas ${tingkat} (Fase D)
- Mata Pelajaran: ${subjectName}
- Semester: ${semester}
- Tahun Ajaran: ${tahunAjaran}

Ketentuan setiap item (ringkas dan padat agar cepat diproses):
1. "tp": Rumusan Tujuan Pembelajaran spesifik, terukur, memuat kompetensi & lingkup materi sesuai CP Fase D SMP Kelas ${tingkat} Semester ${semester} (maksimal 220 karakter).
2. "materi": Judul Topik / Materi Pokok ringkas (maksimal 100 karakter).
3. "kegiatanVariasi": Berikan 2 variasi draf kegiatan tatap muka di kelas (misal: "Diskusi & Kolaborasi", "Praktik & Presentasi"). Setiap variasi wajib memiliki:
   - "label": nama pendekatan (2-4 kata)
   - "pendahuluan": 1-2 kalimat apersepsi, motivasi, dan penyampaian TP
   - "inti": 2-3 kalimat kegiatan inti konkret sesuai materi & TP
   - "penutup": 1-2 kalimat refleksi, kesimpulan, dan tindak lanjut

Gunakan Bahasa Indonesia baku yang natural, ringkas, dan siap dipakai guru di kelas.`;

    const parsed = await generateGeminiJsonWithResilience<{
      items?: Array<{
        tp?: string;
        materi?: string;
        kegiatanVariasi?: Array<{
          label?: string;
          pendahuluan?: string;
          inti?: string;
          penutup?: string;
        }>;
      }>;
    }>({
      ai,
      prompt,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                tp: { type: Type.STRING },
                materi: { type: Type.STRING },
                kegiatanVariasi: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      pendahuluan: { type: Type.STRING },
                      inti: { type: Type.STRING },
                      penutup: { type: Type.STRING },
                    },
                    required: ['label', 'pendahuluan', 'inti', 'penutup'],
                  },
                },
              },
              required: ['tp', 'materi', 'kegiatanVariasi'],
            },
          },
        },
        required: ['items'],
      },
    });

    const items = (Array.isArray(parsed.items) ? parsed.items : [])
      .slice(0, 12)
      .filter((it) => it && typeof it.tp === 'string' && it.tp.trim() && typeof it.materi === 'string' && it.materi.trim())
      .map((it) => ({
        tp: String(it.tp).trim().slice(0, 380),
        materi: String(it.materi).trim().slice(0, 220),
        kegiatanVariasi: (Array.isArray(it.kegiatanVariasi) ? it.kegiatanVariasi : [])
          .slice(0, 4)
          .map((v, vIdx) => ({
            label: String(v?.label ?? `Variasi ${vIdx + 1}`).trim().slice(0, 60),
            pendahuluan: String(v?.pendahuluan ?? '').trim().slice(0, 500),
            inti: String(v?.inti ?? '').trim().slice(0, 900),
            penutup: String(v?.penutup ?? '').trim().slice(0, 500),
          }))
          .filter((v) => v.pendahuluan || v.inti || v.penutup),
      }));

    if (items.length === 0) {
      res.status(502).json({ error: 'Daftar TP yang dihasilkan kosong. Silakan coba lagi.' });
      return;
    }

    res.json({ items });
  } catch (err) {
    const mapped = mapGeminiError(err);
    console.error('Error /api/ai/generate-tp:', mapped.httpStatus, mapped.message);
    res.status(mapped.httpStatus).json({ error: mapped.message });
  }
});

app.post('/api/ai/variation-kegiatan', async (req, res) => {
  try {
    const fbUser = await verifyFirebaseBearerToken(req, res);
    if (!fbUser) return;

    const body = (req.body ?? {}) as {
      tingkatKelas?: string;
      subjectName?: string;
      tp?: string;
      materi?: string;
      currentActivity?: string;
    };

    const tingkatRaw = cleanPromptText(body.tingkatKelas, 10);
    const tingkat =
      tingkatRaw === '8' || tingkatRaw === 'VIII'
        ? '8'
        : tingkatRaw === '9' || tingkatRaw === 'IX'
          ? '9'
          : '7';
    const subjectName = cleanPromptText(body.subjectName, 120);
    const tp = cleanPromptText(body.tp, 400);
    const materi = cleanPromptText(body.materi, 240);
    const currentActivity = cleanPromptText(body.currentActivity, 1000);

    if (!tp || !materi) {
      res.status(400).json({ error: 'TP dan Materi wajib dipilih sebelum mengganti variasi kegiatan.' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = `Buatlah SATU variasi baru kegiatan pembelajaran tatap muka yang kreatif dan berbeda dari draf sebelumnya untuk Kurikulum Merdeka SMP Kelas ${tingkat} (Fase D):
- Mata Pelajaran: ${subjectName || 'Mata Pelajaran SMP'}
- Materi Pokok: ${materi}
- Tujuan Pembelajaran (TP): ${tp}
${currentActivity ? `- Draf kegiatan sebelumnya (hindari pengulangan metode yang sama persis): ${currentActivity}` : ''}

Berikan variasi metode aktif (misalnya eksperimen mini, gallery walk, think-pair-share, studi kasus lokal, atau simulasi interaktif) lengkap dengan:
- "label": nama variasi metode (2-4 kata)
- "pendahuluan": kegiatan pembuka, apersepsi, dan pertanyaan pemantik singkat
- "inti": langkah pembelajaran inti yang terstruktur dan aktif
- "penutup": refleksi peserta didik, penguatan konsep, dan penugasan singkat`;

    const parsed = await generateGeminiJsonWithResilience<{
      label?: string;
      pendahuluan?: string;
      inti?: string;
      penutup?: string;
    }>({
      ai,
      prompt,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          pendahuluan: { type: Type.STRING },
          inti: { type: Type.STRING },
          penutup: { type: Type.STRING },
        },
        required: ['label', 'pendahuluan', 'inti', 'penutup'],
      },
    });

    res.json({
      variation: {
        label: String(parsed.label ?? 'Variasi Pembelajaran Aktif').trim().slice(0, 60),
        pendahuluan: String(parsed.pendahuluan ?? '').trim().slice(0, 600),
        inti: String(parsed.inti ?? '').trim().slice(0, 1000),
        penutup: String(parsed.penutup ?? '').trim().slice(0, 600),
      },
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    console.error('Error /api/ai/variation-kegiatan:', mapped.httpStatus, mapped.message);
    res.status(mapped.httpStatus).json({ error: mapped.message });
  }
});

app.post('/api/ai/generate-modul-ajar', async (req, res) => {
  try {
    const fbUser = await verifyFirebaseBearerToken(req, res);
    if (!fbUser) return;

    const body = (req.body ?? {}) as {
      tingkatKelas?: string;
      subjectName?: string;
      topik?: string;
      tp?: string;
      alokasiJp?: string;
      modelPembelajaran?: string;
      semester?: string;
      tahunAjaran?: string;
      namaSekolah?: string;
      kktp?: number;
      pembelajaranMendalam?: boolean;
      dimensiProfilLulusan?: unknown;
      prinsipMendalam?: unknown;
      kemitraanPembelajaran?: string;
      lingkunganPembelajaran?: string;
      pemanfaatanDigital?: string;
    };

    const tingkatRaw = cleanPromptText(body.tingkatKelas, 10);
    const tingkat: '7' | '8' | '9' =
      tingkatRaw === '8' || tingkatRaw === 'VIII'
        ? '8'
        : tingkatRaw === '9' || tingkatRaw === 'IX'
          ? '9'
          : '7';
    const subjectName = cleanPromptText(body.subjectName, 120);
    const topik = cleanPromptText(body.topik, 240);
    const tp = cleanPromptText(body.tp, 600);
    const alokasiJp = cleanPromptText(body.alokasiJp, 80) || '2 x 40 Menit (2 JP)';
    const modelPembelajaran =
      cleanPromptText(body.modelPembelajaran, 80) || 'Problem-Based Learning (PBL)';
    const semester = cleanPromptText(body.semester, 20) === 'Genap' ? 'Genap' : 'Ganjil';
    const tahunAjaran = cleanPromptText(body.tahunAjaran, 30) || '2026/2027';
    const namaSekolah = cleanPromptText(body.namaSekolah, 120) || 'SMP Negeri';
    const kktp = Math.max(0, Math.min(100, Number(body.kktp ?? 75) || 75));
    const pembelajaranMendalam = body.pembelajaranMendalam !== false;
    const dimensiDipilih = (Array.isArray(body.dimensiProfilLulusan) ? body.dimensiProfilLulusan : [])
      .map((d) => cleanPromptText(d, 80))
      .filter(Boolean)
      .slice(0, 8);
    const prinsipDipilih = (Array.isArray(body.prinsipMendalam) ? body.prinsipMendalam : [])
      .map((p) => cleanPromptText(p, 60))
      .filter(Boolean)
      .slice(0, 3);
    const kemitraanHint = cleanPromptText(body.kemitraanPembelajaran, 240);
    const lingkunganHint = cleanPromptText(body.lingkunganPembelajaran, 240);
    const digitalHint = cleanPromptText(body.pemanfaatanDigital, 240);

    if (!subjectName || !topik) {
      res.status(400).json({ error: 'Mata pelajaran dan Topik/Materi wajib diisi.' });
      return;
    }

    const ai = getGeminiClient();
    const deepLearningDirectives = pembelajaranMendalam
      ? `
PENDEKATAN WAJIB: PEMBELAJARAN MENDALAM (DEEP LEARNING - KEMENDIKDASMEN):
- Prinsip Utama: ${prinsipDipilih.length > 0 ? prinsipDipilih.join(', ') : 'Berkesadaran (Mindful), Bermakna (Meaningful), Menggembirakan (Joyful)'}.
- Siklus Pengalaman Belajar: Wajib terlihat jelas tahapan MEMAHAMI, MENGAPLIKASI, dan MEREFLEKSI pada kegiatan pembelajaran.
- 8 Dimensi Profil Lulusan Acuan: Keimanan & Ketakwaan terhadap Tuhan YME, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi.${dimensiDipilih.length > 0 ? ` (Prioritaskan dimensi pilihan guru: ${dimensiDipilih.join(', ')})` : ''}
- Kerangka Pembelajaran: Praktik Pedagogis (${modelPembelajaran}), Kemitraan Pembelajaran (${kemitraanHint || 'kolaborasi teman sebaya/orang tua/narasumber relevan'}), Lingkungan Pembelajaran (${lingkunganHint || 'iklim kelas aman, nyaman, interaktif, saling menghargai'}), dan Pemanfaatan Digital (${digitalHint || 'media visual/simulasi/kuis interaktif sesuai konteks SMP'}).`
      : '';

    const prompt = `Anda adalah ahli Kurikulum Merdeka & Pembelajaran Mendalam SMP (Fase D) Indonesia.
Susunlah MODUL AJAR SMP (FASE D) yang sangat lengkap, operasional, dan siap dicetak/digunakan guru dengan rincian berikut:
- Nama Sekolah: ${namaSekolah}
- Jenjang/Fase: SMP Kelas ${tingkat} (Fase D)
- Semester / Tahun Ajaran: ${semester} / ${tahunAjaran}
- Mata Pelajaran: ${subjectName}
- Topik / Materi Pokok: ${topik}
- Tujuan Pembelajaran Awal (bisa disempurnakan sesuai CP Fase D): ${tp || `Sesuaikan dengan topik ${topik}`}
- Alokasi Waktu: ${alokasiJp}
- Model Pembelajaran Wajib: ${modelPembelajaran}
- Kriteria Ketuntasan (KKTP) Acuan Sekolah: Nilai minimal ${kktp}
${deepLearningDirectives}

Isilah seluruh 19 komponen JSON berikut secara lengkap, operasional, padat, terstruktur dengan penomoran yang jelas (jaga tiap bagian ringkas namun menyeluruh agar seluruh JSON selesai utuh tanpa terpotong):
1. "kompetensiAwal": Prasyarat pengetahuan/keterampilan & kesiapan belajar awal siswa.
2. "profilPelajarPancasila": Array berisi 3 sampai 5 Dimensi Profil Lulusan / Profil Pelajar Pancasila yang relevan (cantumkan nama dimensi + konteks singkat penerapannya).
3. "saranaPrasarana": Cantumkan terstruktur: (a) Sarana, Media & Sumber Belajar, (b) Lingkungan Pembelajaran (${lingkunganHint || 'iklim aman, nyaman, kolaboratif'}), dan (c) Pemanfaatan Digital (${digitalHint || 'alat/platform digital pendukung'}).
4. "targetPesertaDidik": Penjelasan target siswa reguler, strategi pembelajaran berdiferensiasi (konten, proses, produk), dan Kemitraan Pembelajaran (${kemitraanHint || 'kolaborasi antarsiswa/orang tua/lingkungan sekitar'}).
5. "topikMateri": Topik/Materi pokok yang jelas (maks 220 karakter).
6. "tujuanPembelajaran": Rumusan Tujuan Pembelajaran Fase D yang terukur dan operasional (maks 900 karakter).
7. "pemahamanBermakna": Kalimat pemahaman bermakna bagi kehidupan nyata siswa sekaligus penekanan Prinsip Pembelajaran Mendalam (Berkesadaran/Mindful, Bermakna/Meaningful, Menggembirakan/Joyful).
8. "pertanyaanPemantik": Array berisi 3 sampai 5 pertanyaan pemantik HOTS yang memicu rasa ingin tahu mendalam.
9. "kegiatanPendahuluan": Langkah pembukaan yang membangun kesiapan Berkesadaran (Mindful: fokus, kesadaran tujuan, koneksi diri), apersepsi Bermakna (Meaningful), dan suasana Menggembirakan (Joyful: ice breaking/tantangan ringan).
10. "kegiatanInti": Langkah kegiatan inti yang WAJIB memadukan sintaks resmi model "${modelPembelajaran}" dengan 3 Pengalaman Belajar Pembelajaran Mendalam secara eksplisit: (1) TAHAP MEMAHAMI (eksplorasi konsep esensial), (2) TAHAP MENGAPLIKASI (penerapan kontekstual/proyek/solusi masalah), dan (3) TAHAP MEREFLEKSI (penarikan makna & evaluasi proses belajar), disertai estimasi waktu & label prinsip Berkesadaran/Bermakna/Menggembirakan (padat, 220-360 kata).
11. "kegiatanPenutup": Refleksi mendalam siswa (pemahaman, perasaan, strategi belajar), kesimpulan bermakna bersama, umpan balik konstruktif, tindak lanjut, dan doa.
12. "asesmenDiagnostik": Instrumen/teknik asesmen awal (assessment as/for learning: kesiapan kognitif & profil belajar siswa).
13. "asesmenFormatif": Teknik asesmen formatif proses (observasi kolaborasi, diskusi, penilaian diri/antarsejawat, dan umpan balik mendalam).
14. "asesmenSumatif": 3-4 contoh soal/tugas autentik HOTS lingkup materi lengkap dengan indikator/kunci jawaban ringkas.
15. "rubrikPenilaian": Rubrik penilaian autentik terstruktur (kriteria pemahaman konsep, aplikasi/keterampilan, refleksi/kolaborasi dengan rentang skor 1-4: Perlu Bimbingan, Cukup, Baik, Sangat Baik).
16. "kktpDeskripsi": Penjabaran KKTP (interval nilai dan kriteria ketercapaian berdasarkan nilai acuan ${kktp}, serta rencana tindak lanjut remedial & pengayaan).
17. "lkpdJudul": Judul Lembar Kerja Peserta Didik (LKPD).
18. "lkpdPetunjuk": Petunjuk pengerjaan LKPD untuk siswa (identitas kelompok, alat bahan, aturan kerja kolaboratif).
19. "lkpdTugas": Isi LKPD siap cetak berisi stimulus/kasus kontekstual (Memahami), panduan/tabel aktivitas pemecahan masalah (Mengaplikasi), 4 pertanyaan pemandu HOTS, dan kotak Refleksi Belajar Mendalam (Merefleksi).`;

    const parsed = await generateGeminiJsonWithResilience<Record<string, unknown>>({
      ai,
      prompt,
      preferFast: true,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          kompetensiAwal: { type: Type.STRING },
          profilPelajarPancasila: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          saranaPrasarana: { type: Type.STRING },
          targetPesertaDidik: { type: Type.STRING },
          topikMateri: { type: Type.STRING },
          tujuanPembelajaran: { type: Type.STRING },
          pemahamanBermakna: { type: Type.STRING },
          pertanyaanPemantik: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          kegiatanPendahuluan: { type: Type.STRING },
          kegiatanInti: { type: Type.STRING },
          kegiatanPenutup: { type: Type.STRING },
          asesmenDiagnostik: { type: Type.STRING },
          asesmenFormatif: { type: Type.STRING },
          asesmenSumatif: { type: Type.STRING },
          rubrikPenilaian: { type: Type.STRING },
          kktpDeskripsi: { type: Type.STRING },
          lkpdJudul: { type: Type.STRING },
          lkpdPetunjuk: { type: Type.STRING },
          lkpdTugas: { type: Type.STRING },
        },
        required: [
          'kompetensiAwal',
          'profilPelajarPancasila',
          'saranaPrasarana',
          'targetPesertaDidik',
          'topikMateri',
          'tujuanPembelajaran',
          'pemahamanBermakna',
          'pertanyaanPemantik',
          'kegiatanPendahuluan',
          'kegiatanInti',
          'kegiatanPenutup',
          'asesmenDiagnostik',
          'asesmenFormatif',
          'asesmenSumatif',
          'rubrikPenilaian',
          'kktpDeskripsi',
          'lkpdJudul',
          'lkpdPetunjuk',
          'lkpdTugas',
        ],
      },
    });

    const cleanArr = (val: unknown, maxItems: number, maxItemLen: number): string[] =>
      (Array.isArray(val) ? val : [])
        .map((v) => String(v ?? '').trim().slice(0, maxItemLen))
        .filter(Boolean)
        .slice(0, maxItems);

    res.json({
      modul: {
        tingkat,
        fase: 'Fase D',
        subjectName,
        semester,
        tahunAjaran,
        alokasiJp,
        modelPembelajaran,
        kompetensiAwal: String(parsed.kompetensiAwal ?? '').trim().slice(0, 1900),
        profilPelajarPancasila: cleanArr(parsed.profilPelajarPancasila, 8, 115),
        saranaPrasarana: String(parsed.saranaPrasarana ?? '').trim().slice(0, 1900),
        targetPesertaDidik: String(parsed.targetPesertaDidik ?? '').trim().slice(0, 1900),
        topikMateri: String(parsed.topikMateri ?? topik).trim().slice(0, 230),
        tujuanPembelajaran: String(parsed.tujuanPembelajaran ?? tp).trim().slice(0, 1150),
        pemahamanBermakna: String(parsed.pemahamanBermakna ?? '').trim().slice(0, 1900),
        pertanyaanPemantik: cleanArr(parsed.pertanyaanPemantik, 10, 380),
        kegiatanPendahuluan: String(parsed.kegiatanPendahuluan ?? '').trim().slice(0, 3800),
        kegiatanInti: String(parsed.kegiatanInti ?? '').trim().slice(0, 7800),
        kegiatanPenutup: String(parsed.kegiatanPenutup ?? '').trim().slice(0, 3800),
        asesmenDiagnostik: String(parsed.asesmenDiagnostik ?? '').trim().slice(0, 2900),
        asesmenFormatif: String(parsed.asesmenFormatif ?? '').trim().slice(0, 2900),
        asesmenSumatif: String(parsed.asesmenSumatif ?? '').trim().slice(0, 2900),
        rubrikPenilaian: String(parsed.rubrikPenilaian ?? '').trim().slice(0, 5800),
        kktpDeskripsi: String(parsed.kktpDeskripsi ?? '').trim().slice(0, 2900),
        lkpdJudul: String(parsed.lkpdJudul ?? `LKPD: ${topik}`).trim().slice(0, 230),
        lkpdPetunjuk: String(parsed.lkpdPetunjuk ?? '').trim().slice(0, 2900),
        lkpdTugas: String(parsed.lkpdTugas ?? '').trim().slice(0, 7800),
      },
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    console.error('Error /api/ai/generate-modul-ajar:', mapped.httpStatus, mapped.message);
    res.status(mapped.httpStatus).json({ error: mapped.message });
  }
});

app.post('/api/ai/generate-modul-ajar-lengkap', async (req, res) => {
  try {
    const fbUser = await verifyFirebaseBearerToken(req, res);
    if (!fbUser) return;

    const body = (req.body ?? {}) as {
      sekolah?: string;
      tglBuat?: string;
      namaKepsek?: string;
      nipKepsek?: string;
      namaGuru?: string;
      nipGuru?: string;
      mapel?: string;
      kelasSem?: string;
      materi?: string;
      jmlPertemuan?: number;
      jpPertemuan?: string;
      targetSiswa?: string;
      diferensiasi?: string;
      autoAiTp?: boolean;
      tpInput?: string;
      metode?: string;
      useSSK?: boolean;
      sskTema?: string;
      dplList?: unknown;
      bentukSoal?: string;
      jmlSoal?: number;
      levelC?: string;
    };

    const sekolah = cleanPromptText(body.sekolah, 160) || '[Nama SMP]';
    const tglBuat = cleanPromptText(body.tglBuat, 120) || '[Tempat, Tanggal Pengesahan]';
    const namaKepsek = cleanPromptText(body.namaKepsek, 140) || '[Nama Kepala Sekolah]';
    const nipKepsek = cleanPromptText(body.nipKepsek, 60) || '-';
    const namaGuru = cleanPromptText(body.namaGuru, 140) || '[Nama Guru Mapel]';
    const nipGuru = cleanPromptText(body.nipGuru, 60) || '-';
    const mapel = cleanPromptText(body.mapel, 120);
    const kelasSem = cleanPromptText(body.kelasSem, 100) || 'Fase D / Kelas 7 / Semester Ganjil';
    const materi = cleanPromptText(body.materi, 260);
    const jmlPertemuan = Math.max(1, Math.min(12, Math.round(Number(body.jmlPertemuan ?? 2) || 2)));
    const jpPertemuan = cleanPromptText(body.jpPertemuan, 80) || '2 x 40 menit';
    const targetSiswa =
      cleanPromptText(body.targetSiswa, 220) ||
      'Peserta didik reguler/tipikal (dengan diferensiasi untuk siswa perlu bimbingan dan pencapaian tinggi)';
    const diferensiasi =
      cleanPromptText(body.diferensiasi, 200) ||
      '32 siswa | Diferensiasi Konten, Proses, dan Produk';
    const autoAiTp = Boolean(body.autoAiTp);
    const tpInput = cleanPromptText(body.tpInput, 1800);
    const metode = cleanPromptText(body.metode, 120) || 'Problem Based Learning (PBL)';
    const useSSK = Boolean(body.useSSK);
    const sskTema =
      cleanPromptText(body.sskTema, 220) ||
      'Otomatis pilih isu kependudukan yang paling relevan dengan materi pelajaran';
    const dplList = (Array.isArray(body.dplList) ? body.dplList : [])
      .map((d) => cleanPromptText(d, 100))
      .filter(Boolean)
      .slice(0, 8);
    const dplText =
      dplList.length > 0 ? dplList.join(', ') : 'Penalaran Kritis, Kolaborasi, Komunikasi';
    const bentukSoal =
      cleanPromptText(body.bentukSoal, 160) ||
      'Campuran (Pilihan Ganda Kompleks, Studi Kasus, dan Uraian)';
    const jmlSoal = Math.max(1, Math.min(30, Math.round(Number(body.jmlSoal ?? 6) || 6)));
    const levelC =
      cleanPromptText(body.levelC, 180) ||
      '30% C1-C2 (Pengetahuan & Pemahaman), 50% C3 (Aplikasi), 20% C4 (Analisis)';

    if (!mapel || !materi) {
      res.status(400).json({ error: 'Mata pelajaran dan Materi Pokok wajib diisi.' });
      return;
    }

    const tpSection =
      autoAiTp || !tpInput
        ? `* **Tujuan Pembelajaran (TP):** Rumuskan secara otomatis 2–3 Tujuan Pembelajaran (TP) yang spesifik, operasional, dan terukur untuk mata pelajaran **${mapel}** (${kelasSem}) pada topik **${materi}** sesuai Capaian Pembelajaran (CP) Fase D Kurikulum Merdeka terbaru.`
        : `* **Tujuan Pembelajaran (TP) (Gunakan TP pilihan guru berikut ini secara persis sebagai dasar penyusunan KKTP, kegiatan inti, dan asesmen):**\n${tpInput}`;

    const sskDataLine = useSSK
      ? `* **Integrasi Sekolah Siaga Kependudukan (SSK):** YA – Integrasikan isu kependudukan dengan fokus: **${sskTema}** secara kontekstual dan alami ke dalam Pemahaman Bermakna, Kegiatan Pembelajaran (tandai dengan label **[Integrasi SSK]**), Bahan Bacaan, dan minimal 1 soal/konteks pada LKPD.\n`
      : '';

    const sskStructureLine = useSSK
      ? `     * Sisipkan integrasi materi **Sekolah Siaga Kependudukan (SSK)** sesuai fokus (${sskTema}) secara alami dan tandai dengan label **[Integrasi SSK]**.\n`
      : '';

    const prompt = `Bertindaklah sebagai ahli kurikulum, pengembang perangkat ajar profesional, dan pakar pedagogi Kurikulum Merdeka jenjang SMP/MTs. Buatkan Modul Ajar lengkap, operasional, dan siap cetak berdasarkan spesifikasi berikut:

### A. DATA INPUT MODUL AJAR
* **Satuan Pendidikan:** ${sekolah}
* **Kepala Sekolah & NIP:** ${namaKepsek} / NIP. ${nipKepsek}
* **Guru Mata Pelajaran & NIP:** ${namaGuru} / NIP. ${nipGuru}
* **Tempat & Tanggal Pengesahan (Khusus Tanda Tangan Bawah):** ${tglBuat}
* **Mata Pelajaran:** ${mapel}
* **Fase / Kelas / Semester:** ${kelasSem}
* **Materi Pokok / Topik:** ${materi}
* **Alokasi Waktu:** ${jmlPertemuan} Pertemuan (${jpPertemuan} per pertemuan)
* **Target Peserta Didik:** ${targetSiswa} (${diferensiasi})
${tpSection}
* **Model / Metode Pembelajaran:** ${metode}
* **Pendekatan Pembelajaran Mendalam (Deep Learning):** Terapkan prinsip **Berkesadaran (Mindful)**, **Bermakna (Meaningful)**, dan **Menggembirakan (Joyful)** secara eksplisit di dalam langkah pembelajaran.
${sskDataLine}* **Dimensi Profil Lulusan (DPL) yang Dinilai:** ${dplText}
* **Spesifikasi LKPD & Asesmen:**
  * **Bentuk Soal LKPD:** ${bentukSoal}
  * **Distribusi Level Kognitif (Taksonomi Bloom Revisi):** ${levelC}
  * **Jumlah Soal LKPD:** ${jmlSoal} soal

---

### B. INSTRUKSI STRUKTUR OUTPUT MODUL AJAR
Susun modul ajar dengan sistematika dan ketentuan berikut dan isikan seluruhnya ke dalam properti JSON secara lengkap dan operasional tanpa menyingkat bagian kegiatan inti maupun soal LKPD:

1. **INFORMASI UMUM**
   * "kompetensiAwal": Pengetahuan/keterampilan prasyarat sebelum mempelajari materi ini.
   * "dimensiProfilLulusan": Array berisi objek { "dimensi", "indikator" } untuk setiap DPL yang dipilih (${dplText}), menjabarkan indikator perilaku spesifik yang diamati/dinilai.
   * "saranaPrasarana": Media, alat, bahan, lingkungan belajar, pemanfaatan digital, dan sumber belajar konkret.
   * "targetPesertaDidik": Uraikan karakteristik, jumlah siswa, serta strategi diferensiasi konkret (${diferensiasi}) untuk mengakomodasi siswa yang perlu bimbingan, reguler, dan pencapaian tinggi.

2. **KOMPONEN INTI**
   * "tujuanPembelajaran": Array string berisi TP sesuai spesifikasi di atas.
   * "kktp": Array string berisi Kriteria Ketercapaian Tujuan Pembelajaran (KKTP) yang terukur sesuai TP dan CP Fase D terbaru.
   * "pemahamanBermakna": Manfaat kontekstual materi dalam kehidupan nyata siswa SMP${useSSK ? ` (sertakan konteks SSK: ${sskTema})` : ''}.
   * "pertanyaanPemantik": Array string berisi 2–3 pertanyaan terbuka HOTS.
   * "pertemuan": Array berisi TEPAT ${jmlPertemuan} objek pertemuan (pertemuanKe 1 sampai ${jmlPertemuan}, alokasiWaktu "${jpPertemuan}"). Setiap pertemuan WAJIB memuat:
     - "pendahuluan": Langkah pembukaan lengkap estimasi menit, kesiapan belajar, apersepsi, pertanyaan pemantik, dan label **[Mindful]**, **[Meaningful]**, **[Joyful]** yang relevan.
     - "kegiatanInti": Langkah inti lengkap estimasi menit yang WAJIB mengikuti sintak resmi dari model **${metode}** (tuliskan nama tahapan sintak secara eksplisit pada setiap fase kegiatan), memuat pengalaman belajar Pembelajaran Mendalam (Memahami, Mengaplikasi, Merefleksi), serta label **[Mindful]**, **[Meaningful]**, dan **[Joyful]**.
${sskStructureLine}     - "penutup": Kesimpulan bermakna, refleksi, umpan balik, tindak lanjut, dan doa lengkap estimasi menit.
   * "refleksiPesertaDidik": Pertanyaan reflektif untuk peserta didik.
   * "refleksiPendidik": Pertanyaan reflektif untuk pendidik.

3. **LAMPIRAN LENGKAP**
   * "lampiran1BahanBacaan": Lampiran 1 - Ringkasan materi ajar esensial untuk topik **${materi}** (${mapel} ${kelasSem}) secara lengkap, sistematis, akurat, dan komunikatif untuk guru dan peserta didik.
   * "lampiran2LkpdJudul", "lampiran2LkpdTujuan", "lampiran2LkpdPetunjuk": Identitas, tujuan, dan petunjuk kerja LKPD.
   * "lampiran2LkpdSoal": Lampiran 2 - Array berisi TEPAT ${jmlSoal} butir soal dengan bentuk **${bentukSoal}** dan distribusi level kognitif **${levelC}**. Setiap item berisi { "nomor": 1..${jmlSoal}, "levelKognitif": "C1".."C6", "pertanyaan": teks soal lengkap (jika pilihan ganda/kompleks sertakan pilihan A/B/C/D secara jelas dalam teks pertanyaan), "kunciJawaban": kunci jawaban / pembahasan singkat }.${useSSK ? ' Pastikan minimal 1 soal/konteks mengintegrasikan unsur SSK ([Integrasi SSK]).' : ''}
   * "lampiran3AsesmenDiagnostik": Instrumen/pertanyaan singkat asesmen diagnostik awal.
   * "lampiran3FormatifRubrik": Array rubrik observasi sikap/kinerja sesuai Dimensi Profil Lulusan (${dplText}) skala 1–4, masing-masing { "aspekDpl", "skor4SangatBaik", "skor3Baik", "skor2Cukup", "skor1PerluBimbingan" }.
   * "lampiran3SumatifPenskoran": Pedoman penskoran LKPD dan rumus konversi nilai akhir (0–100).
   * "lampiran4Pengayaan": Aktivitas tindak lanjut pengayaan konkret.
   * "lampiran4Remedial": Aktivitas tindak lanjut remedial konkret.
   * "lampiran5Glosarium": Array { "istilah", "definisi" } berisi istilah kunci materi.
   * "lampiran5DaftarPustaka": Array string mencantumkan buku teks utama Kurikulum Merdeka Kemendikbudristek dan referensi relevan.

Pastikan bahasa profesional, instruksional, aplikatif bagi guru di kelas, dan setiap JSON array memiliki jumlah item tepat (${jmlPertemuan} pertemuan dan ${jmlSoal} soal LKPD).`;

    const ai = getGeminiClient();
    const parsed = await generateGeminiJsonWithResilience<Record<string, unknown>>({
      ai,
      prompt,
      preferFast: false,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          kompetensiAwal: { type: Type.STRING },
          dimensiProfilLulusan: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                dimensi: { type: Type.STRING },
                indikator: { type: Type.STRING },
              },
              required: ['dimensi', 'indikator'],
            },
          },
          saranaPrasarana: { type: Type.STRING },
          targetPesertaDidik: { type: Type.STRING },
          tujuanPembelajaran: { type: Type.ARRAY, items: { type: Type.STRING } },
          kktp: { type: Type.ARRAY, items: { type: Type.STRING } },
          pemahamanBermakna: { type: Type.STRING },
          pertanyaanPemantik: { type: Type.ARRAY, items: { type: Type.STRING } },
          pertemuan: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                pertemuanKe: { type: Type.INTEGER },
                alokasiWaktu: { type: Type.STRING },
                pendahuluan: { type: Type.STRING },
                kegiatanInti: { type: Type.STRING },
                penutup: { type: Type.STRING },
              },
              required: ['pertemuanKe', 'alokasiWaktu', 'pendahuluan', 'kegiatanInti', 'penutup'],
            },
          },
          refleksiPesertaDidik: { type: Type.STRING },
          refleksiPendidik: { type: Type.STRING },
          lampiran1BahanBacaan: { type: Type.STRING },
          lampiran2LkpdJudul: { type: Type.STRING },
          lampiran2LkpdTujuan: { type: Type.STRING },
          lampiran2LkpdPetunjuk: { type: Type.STRING },
          lampiran2LkpdSoal: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                nomor: { type: Type.INTEGER },
                levelKognitif: { type: Type.STRING },
                pertanyaan: { type: Type.STRING },
                kunciJawaban: { type: Type.STRING },
              },
              required: ['nomor', 'levelKognitif', 'pertanyaan', 'kunciJawaban'],
            },
          },
          lampiran3AsesmenDiagnostik: { type: Type.STRING },
          lampiran3FormatifRubrik: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                aspekDpl: { type: Type.STRING },
                skor4SangatBaik: { type: Type.STRING },
                skor3Baik: { type: Type.STRING },
                skor2Cukup: { type: Type.STRING },
                skor1PerluBimbingan: { type: Type.STRING },
              },
              required: [
                'aspekDpl',
                'skor4SangatBaik',
                'skor3Baik',
                'skor2Cukup',
                'skor1PerluBimbingan',
              ],
            },
          },
          lampiran3SumatifPenskoran: { type: Type.STRING },
          lampiran4Pengayaan: { type: Type.STRING },
          lampiran4Remedial: { type: Type.STRING },
          lampiran5Glosarium: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                istilah: { type: Type.STRING },
                definisi: { type: Type.STRING },
              },
              required: ['istilah', 'definisi'],
            },
          },
          lampiran5DaftarPustaka: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'kompetensiAwal',
          'dimensiProfilLulusan',
          'saranaPrasarana',
          'targetPesertaDidik',
          'tujuanPembelajaran',
          'kktp',
          'pemahamanBermakna',
          'pertanyaanPemantik',
          'pertemuan',
          'refleksiPesertaDidik',
          'refleksiPendidik',
          'lampiran1BahanBacaan',
          'lampiran2LkpdJudul',
          'lampiran2LkpdTujuan',
          'lampiran2LkpdPetunjuk',
          'lampiran2LkpdSoal',
          'lampiran3AsesmenDiagnostik',
          'lampiran3FormatifRubrik',
          'lampiran3SumatifPenskoran',
          'lampiran4Pengayaan',
          'lampiran4Remedial',
          'lampiran5Glosarium',
          'lampiran5DaftarPustaka',
        ],
      },
    });

    const cleanStringArr = (val: unknown, maxItems: number): string[] =>
      (Array.isArray(val) ? val : [])
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
        .slice(0, maxItems);

    const dplArr = (Array.isArray(parsed.dimensiProfilLulusan) ? parsed.dimensiProfilLulusan : [])
      .slice(0, 8)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          dimensi: String(obj.dimensi ?? '').trim(),
          indikator: String(obj.indikator ?? '').trim(),
        };
      })
      .filter((it) => it.dimensi || it.indikator);

    const pertemuanArr = (Array.isArray(parsed.pertemuan) ? parsed.pertemuan : [])
      .slice(0, 12)
      .map((item, idx) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          pertemuanKe: Number(obj.pertemuanKe) || idx + 1,
          alokasiWaktu: String(obj.alokasiWaktu ?? jpPertemuan).trim() || jpPertemuan,
          pendahuluan: String(obj.pendahuluan ?? '').trim(),
          kegiatanInti: String(obj.kegiatanInti ?? '').trim(),
          penutup: String(obj.penutup ?? '').trim(),
        };
      })
      .filter((p) => p.pendahuluan || p.kegiatanInti || p.penutup);

    const soalArr = (Array.isArray(parsed.lampiran2LkpdSoal) ? parsed.lampiran2LkpdSoal : [])
      .slice(0, 30)
      .map((item, idx) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          nomor: Number(obj.nomor) || idx + 1,
          levelKognitif: String(obj.levelKognitif ?? 'C3').trim(),
          pertanyaan: String(obj.pertanyaan ?? '').trim(),
          kunciJawaban: String(obj.kunciJawaban ?? '').trim(),
        };
      })
      .filter((s) => s.pertanyaan);

    const rubrikArr = (
      Array.isArray(parsed.lampiran3FormatifRubrik) ? parsed.lampiran3FormatifRubrik : []
    )
      .slice(0, 8)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          aspekDpl: String(obj.aspekDpl ?? '').trim(),
          skor4SangatBaik: String(obj.skor4SangatBaik ?? '').trim(),
          skor3Baik: String(obj.skor3Baik ?? '').trim(),
          skor2Cukup: String(obj.skor2Cukup ?? '').trim(),
          skor1PerluBimbingan: String(obj.skor1PerluBimbingan ?? '').trim(),
        };
      })
      .filter((r) => r.aspekDpl);

    const glosariumArr = (
      Array.isArray(parsed.lampiran5Glosarium) ? parsed.lampiran5Glosarium : []
    )
      .slice(0, 20)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          istilah: String(obj.istilah ?? '').trim(),
          definisi: String(obj.definisi ?? '').trim(),
        };
      })
      .filter((g) => g.istilah && g.definisi);

    res.json({
      modul: {
        identitas: {
          sekolah,
          tglBuat,
          namaKepsek,
          nipKepsek,
          namaGuru,
          nipGuru,
          mapel,
          kelasSem,
          materi,
          jmlPertemuan,
          jpPertemuan,
          targetSiswa,
          diferensiasi,
          autoAiTp,
          tpInput,
          metode,
          useSSK,
          sskTema,
          dplList,
          bentukSoal,
          jmlSoal,
          levelC,
        },
        informasiUmum: {
          kompetensiAwal: String(parsed.kompetensiAwal ?? '').trim(),
          dimensiProfilLulusan: dplArr,
          saranaPrasarana: String(parsed.saranaPrasarana ?? '').trim(),
          targetPesertaDidik: String(parsed.targetPesertaDidik ?? '').trim(),
        },
        komponenInti: {
          tujuanPembelajaran: cleanStringArr(parsed.tujuanPembelajaran, 10),
          kktp: cleanStringArr(parsed.kktp, 12),
          pemahamanBermakna: String(parsed.pemahamanBermakna ?? '').trim(),
          pertanyaanPemantik: cleanStringArr(parsed.pertanyaanPemantik, 8),
          pertemuan: pertemuanArr,
          refleksiPesertaDidik: String(parsed.refleksiPesertaDidik ?? '').trim(),
          refleksiPendidik: String(parsed.refleksiPendidik ?? '').trim(),
        },
        lampiran: {
          lampiran1BahanBacaan: String(parsed.lampiran1BahanBacaan ?? '').trim(),
          lampiran2Lkpd: {
            judul: String(parsed.lampiran2LkpdJudul ?? `LKPD: ${materi}`).trim(),
            tujuan: String(parsed.lampiran2LkpdTujuan ?? '').trim(),
            petunjuk: String(parsed.lampiran2LkpdPetunjuk ?? '').trim(),
            daftarSoal: soalArr,
          },
          lampiran3Asesmen: {
            asesmenDiagnostik: String(parsed.lampiran3AsesmenDiagnostik ?? '').trim(),
            asesmenFormatifRubrik: rubrikArr,
            asesmenSumatifPenskoran: String(parsed.lampiran3SumatifPenskoran ?? '').trim(),
          },
          lampiran4PengayaanRemedial: {
            pengayaan: String(parsed.lampiran4Pengayaan ?? '').trim(),
            remedial: String(parsed.lampiran4Remedial ?? '').trim(),
          },
          lampiran5GlosariumDaftarPustaka: {
            glosarium: glosariumArr,
            daftarPustaka: cleanStringArr(parsed.lampiran5DaftarPustaka, 12),
          },
        },
      },
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    console.error('Error /api/ai/generate-modul-ajar-lengkap:', mapped.httpStatus, mapped.message);
    res.status(mapped.httpStatus).json({ error: mapped.message });
  }
});

app.post('/api/ai/generate-soal', async (req, res) => {
  try {
    const fbUser = await verifyFirebaseBearerToken(req, res);
    if (!fbUser) return;

    const body = (req.body ?? {}) as {
      sekolah?: string;
      tglBuat?: string;
      namaKepsek?: string;
      nipKepsek?: string;
      namaGuru?: string;
      nipGuru?: string;
      mapel?: string;
      kelasSem?: string;
      tahunAjaran?: string;
      peruntukan?: string;
      alokasiWaktu?: string;
      materiList?: unknown;
      autoAiTp?: boolean;
      tpInput?: string;
      jenisSoal?: string;
      bentukSoal?: string;
      komposisiBentuk?: string;
      jumlahSoal?: number;
      tingkatKesukaran?: string;
      levelKognitif?: string;
      sertakanStimulus?: boolean;
      catatanKhusus?: string;
    };

    const sekolah = cleanPromptText(body.sekolah, 160) || '[Nama SMP]';
    const tglBuat = cleanPromptText(body.tglBuat, 120) || '[Tempat, Tanggal Pengesahan]';
    const namaKepsek = cleanPromptText(body.namaKepsek, 140) || '[Nama Kepala Sekolah]';
    const nipKepsek = cleanPromptText(body.nipKepsek, 60) || '-';
    const namaGuru = cleanPromptText(body.namaGuru, 140) || '[Nama Guru Mapel]';
    const nipGuru = cleanPromptText(body.nipGuru, 60) || '-';
    const mapel = cleanPromptText(body.mapel, 120);
    const kelasSem = cleanPromptText(body.kelasSem, 100) || 'Fase D / Kelas 7 / Semester Ganjil';
    const tahunAjaran = cleanPromptText(body.tahunAjaran, 40) || '2026/2027';
    const peruntukanRaw = cleanPromptText(body.peruntukan, 40) || 'UH';
    const peruntukan =
      peruntukanRaw === 'ATS' ||
      peruntukanRaw === 'ASAS' ||
      peruntukanRaw === 'ASAJ' ||
      peruntukanRaw === 'Latihan TKA'
        ? peruntukanRaw
        : 'UH';
    const alokasiWaktu = cleanPromptText(body.alokasiWaktu, 60) || '60 menit';
    const materiList = (Array.isArray(body.materiList) ? body.materiList : [])
      .map((m) => cleanPromptText(m, 240))
      .filter(Boolean)
      .slice(0, 15);
    const autoAiTp = Boolean(body.autoAiTp);
    const tpInput = cleanPromptText(body.tpInput, 2600);
    const jenisSoal =
      cleanPromptText(body.jenisSoal, 180) ||
      'Campuran (Konseptual, Kontekstual & Penalaran HOTS)';
    const bentukSoal =
      cleanPromptText(body.bentukSoal, 180) || 'Pilihan Ganda (4 Opsi A, B, C, D)';
    const komposisiBentuk = cleanPromptText(body.komposisiBentuk, 220);
    const jumlahSoal = Math.max(1, Math.min(40, Math.round(Number(body.jumlahSoal ?? 10) || 10)));
    const tingkatKesukaran =
      cleanPromptText(body.tingkatKesukaran, 180) ||
      'Proporsional Standar (30% Mudah, 50% Sedang, 20% Sulit)';
    const levelKognitif =
      cleanPromptText(body.levelKognitif, 180) ||
      'Merata C1-C6 sesuai tingkat kesukaran (30% C1-C2, 50% C3, 20% C4-C6)';
    const sertakanStimulus = body.sertakanStimulus !== false;
    const catatanKhusus = cleanPromptText(body.catatanKhusus, 500);

    if (!mapel || materiList.length === 0) {
      res.status(400).json({ error: 'Mata pelajaran dan minimal 1 Materi Pokok wajib diisi.' });
      return;
    }

    const materiText = materiList.join('; ');
    const tpSection =
      autoAiTp || !tpInput
        ? `* Tujuan Pembelajaran (TP): Rumuskan TP yang relevan & terukur untuk mapel ${mapel} (${kelasSem}) berdasarkan materi: ${materiText}.`
        : `* Tujuan Pembelajaran (TP) Pilihan Guru (jadikan dasar indikator kisi-kisi & soal):\n${tpInput}`;

    const prompt = `Bertindaklah sebagai ahli evaluasi pembelajaran dan penulis soal profesional Kurikulum Merdeka jenjang SMP/MTs.
Susun paket asesmen lengkap dalam format JSON terstruktur untuk spesifikasi berikut:

- Satuan Pendidikan: ${sekolah} (${tahunAjaran})
- Mata Pelajaran: ${mapel}
- Fase / Kelas / Semester: ${kelasSem}
- Peruntukan Soal: ${peruntukan} (Waktu: ${alokasiWaktu})
- Cakupan Materi: ${materiText}
${tpSection}
- Jenis / Karakteristik Soal: ${jenisSoal}
- Bentuk Soal: ${bentukSoal}${komposisiBentuk ? ` (Komposisi: ${komposisiBentuk})` : ''}
- Jumlah Total Soal: TEPAT ${jumlahSoal} butir soal (nomor 1 sampai ${jumlahSoal})
- Tingkat Kesukaran Soal: ${tingkatKesukaran}
- Distribusi Level Kognitif (Taksonomi Bloom): ${levelKognitif}
- Stimulus Kontekstual: ${sertakanStimulus ? 'YA, sertakan stimulus (teks/data/kasus singkat) pada soal literasi/numerasi/HOTS' : 'Opsional jika diperlukan soal'}
${catatanKhusus ? `- Catatan Khusus Guru: ${catatanKhusus}` : ''}

ATURAN OUTPUT WAJIB:
1. "judulUjian": Judul resmi naskah ujian (contoh: "ASESMEN TENGAH SEMESTER (ATS) - ${mapel.toUpperCase()}").
2. "petunjukUmum": Array berisi 3–5 butir petunjuk pengerjaan untuk siswa.
3. "kisiKisi": Array berisi TEPAT ${jumlahSoal} item (nomorSoal 1..${jumlahSoal}), masing-masing memuat materi, tp, indikatorSoal (gunakan kata kerja operasional terukur), bentukSoal, levelKognitif ("C1".."C6"), dan tingkatKesukaran ("Mudah" | "Sedang" | "Sulit").
4. "daftarSoal": Array berisi TEPAT ${jumlahSoal} item soal (nomor 1..${jumlahSoal}) yang selaras 1-ke-1 dengan kisiKisi:
   - Jika bentuk soal Pilihan Ganda, isi "pilihanGanda" dengan tepat 4 opsi berlabel ["A. ...", "B. ...", "C. ...", "D. ..."].
   - Jika Pilihan Ganda Kompleks, isi "pilihanGanda" dengan opsi/pernyataan yang jelas.
   - Jika Uraian / Isian Singkat / Menjodohkan, "pilihanGanda" boleh array kosong [] dan uraikan pasangan/pertanyaan di "pertanyaan".
   - Isi "stimulus" bila soal memakai teks/tabel/kasus pengantar (atau string kosong "" jika tidak perlu).
   - Isi "kunciJawaban" dengan jawaban benar yang tepat, dan "pembahasan" dengan penjelasan singkat padat (1–2 kalimat agar tidak melebihi batas token).
   - Isi "skorMaksimal" (bilangan bulat) sedemikian rupa sehingga total seluruh skorMaksimal soal berjumlah 100 (atau kelipatan logis dengan rumusNilaiAkhir jelas).
5. "rubrikPenilaian":
   - "totalSkorMaksimal": Total penjumlahan skorMaksimal seluruh soal.
   - "rumusNilaiAkhir": Rumus konversi skor ke nilai skala 0–100.
   - "pedomanPerBentuk": Tabel rincian per bentuk soal (bentukSoal, jumlahButir, skorPerButir, totalSkor, keterangan).
   - "rubrikUraian": Rubrik penskoran analitik (minimal 1–3 baris kriteria skorPenuh, skorSebagian, skorMinim, skorMaks; untuk soal objektif murni jelaskan kriteria skor benar/salah).
   - "kriteriaKetuntasan": Panduan interpretasi KKTP & tindak lanjut remedial/pengayaan.

Pastikan seluruh ${jumlahSoal} soal lengkap tanpa disingkat.`;

    const ai = getGeminiClient();
    const parsed = await generateGeminiJsonWithResilience<Record<string, unknown>>({
      ai,
      prompt,
      preferFast: false,
      hydrogenTimeoutMs: jumlahSoal >= 20 ? 90_000 : 65_000,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          judulUjian: { type: Type.STRING },
          petunjukUmum: { type: Type.ARRAY, items: { type: Type.STRING } },
          kisiKisi: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                nomorSoal: { type: Type.INTEGER },
                materi: { type: Type.STRING },
                tp: { type: Type.STRING },
                indikatorSoal: { type: Type.STRING },
                bentukSoal: { type: Type.STRING },
                levelKognitif: { type: Type.STRING },
                tingkatKesukaran: { type: Type.STRING },
              },
              required: [
                'nomorSoal',
                'materi',
                'tp',
                'indikatorSoal',
                'bentukSoal',
                'levelKognitif',
                'tingkatKesukaran',
              ],
            },
          },
          daftarSoal: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                nomor: { type: Type.INTEGER },
                bentuk: { type: Type.STRING },
                levelKognitif: { type: Type.STRING },
                tingkatKesukaran: { type: Type.STRING },
                stimulus: { type: Type.STRING },
                pertanyaan: { type: Type.STRING },
                pilihanGanda: { type: Type.ARRAY, items: { type: Type.STRING } },
                kunciJawaban: { type: Type.STRING },
                pembahasan: { type: Type.STRING },
                skorMaksimal: { type: Type.INTEGER },
              },
              required: [
                'nomor',
                'bentuk',
                'levelKognitif',
                'tingkatKesukaran',
                'pertanyaan',
                'kunciJawaban',
                'pembahasan',
                'skorMaksimal',
              ],
            },
          },
          rubrikPenilaian: {
            type: Type.OBJECT,
            properties: {
              totalSkorMaksimal: { type: Type.INTEGER },
              rumusNilaiAkhir: { type: Type.STRING },
              pedomanPerBentuk: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    bentukSoal: { type: Type.STRING },
                    jumlahButir: { type: Type.INTEGER },
                    skorPerButir: { type: Type.STRING },
                    totalSkor: { type: Type.INTEGER },
                    keterangan: { type: Type.STRING },
                  },
                  required: [
                    'bentukSoal',
                    'jumlahButir',
                    'skorPerButir',
                    'totalSkor',
                    'keterangan',
                  ],
                },
              },
              rubrikUraian: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    nomorAtauKriteria: { type: Type.STRING },
                    skorPenuh: { type: Type.STRING },
                    skorSebagian: { type: Type.STRING },
                    skorMinim: { type: Type.STRING },
                    skorMaks: { type: Type.INTEGER },
                  },
                  required: [
                    'nomorAtauKriteria',
                    'skorPenuh',
                    'skorSebagian',
                    'skorMinim',
                    'skorMaks',
                  ],
                },
              },
              kriteriaKetuntasan: { type: Type.STRING },
            },
            required: [
              'totalSkorMaksimal',
              'rumusNilaiAkhir',
              'pedomanPerBentuk',
              'rubrikUraian',
              'kriteriaKetuntasan',
            ],
          },
        },
        required: ['judulUjian', 'petunjukUmum', 'kisiKisi', 'daftarSoal', 'rubrikPenilaian'],
      },
    });

    const petunjukUmum = (Array.isArray(parsed.petunjukUmum) ? parsed.petunjukUmum : [])
      .map((v) => String(v ?? '').trim())
      .filter(Boolean)
      .slice(0, 8);

    const kisiKisi = (Array.isArray(parsed.kisiKisi) ? parsed.kisiKisi : [])
      .slice(0, 40)
      .map((item, idx) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          nomorSoal: Number(obj.nomorSoal) || idx + 1,
          materi: String(obj.materi ?? materiList[0] ?? '').trim(),
          tp: String(obj.tp ?? '').trim(),
          indikatorSoal: String(obj.indikatorSoal ?? '').trim(),
          bentukSoal: String(obj.bentukSoal ?? bentukSoal).trim(),
          levelKognitif: String(obj.levelKognitif ?? 'C3').trim(),
          tingkatKesukaran: String(obj.tingkatKesukaran ?? 'Sedang').trim(),
        };
      })
      .filter((k) => k.indikatorSoal || k.tp);

    const daftarSoal = (Array.isArray(parsed.daftarSoal) ? parsed.daftarSoal : [])
      .slice(0, 40)
      .map((item, idx) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const pilihan = (Array.isArray(obj.pilihanGanda) ? obj.pilihanGanda : [])
          .map((o) => String(o ?? '').trim())
          .filter(Boolean)
          .slice(0, 8);
        return {
          nomor: Number(obj.nomor) || idx + 1,
          bentuk: String(obj.bentuk ?? bentukSoal).trim(),
          levelKognitif: String(obj.levelKognitif ?? 'C3').trim(),
          tingkatKesukaran: String(obj.tingkatKesukaran ?? 'Sedang').trim(),
          stimulus: String(obj.stimulus ?? '').trim(),
          pertanyaan: String(obj.pertanyaan ?? '').trim(),
          pilihanGanda: pilihan,
          kunciJawaban: String(obj.kunciJawaban ?? '').trim(),
          pembahasan: String(obj.pembahasan ?? '').trim(),
          skorMaksimal: Math.max(1, Math.round(Number(obj.skorMaksimal) || 1)),
        };
      })
      .filter((q) => q.pertanyaan);

    const rubRaw =
      parsed.rubrikPenilaian && typeof parsed.rubrikPenilaian === 'object'
        ? (parsed.rubrikPenilaian as Record<string, unknown>)
        : {};

    const pedomanPerBentuk = (
      Array.isArray(rubRaw.pedomanPerBentuk) ? rubRaw.pedomanPerBentuk : []
    )
      .slice(0, 10)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          bentukSoal: String(obj.bentukSoal ?? '').trim(),
          jumlahButir: Number(obj.jumlahButir) || 0,
          skorPerButir: String(obj.skorPerButir ?? '').trim(),
          totalSkor: Number(obj.totalSkor) || 0,
          keterangan: String(obj.keterangan ?? '').trim(),
        };
      })
      .filter((r) => r.bentukSoal);

    const rubrikUraian = (Array.isArray(rubRaw.rubrikUraian) ? rubRaw.rubrikUraian : [])
      .slice(0, 15)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          nomorAtauKriteria: String(obj.nomorAtauKriteria ?? '').trim(),
          skorPenuh: String(obj.skorPenuh ?? '').trim(),
          skorSebagian: String(obj.skorSebagian ?? '').trim(),
          skorMinim: String(obj.skorMinim ?? '').trim(),
          skorMaks: Number(obj.skorMaks) || 0,
        };
      })
      .filter((r) => r.nomorAtauKriteria);

    const sumSoalSkor = daftarSoal.reduce((acc, q) => acc + q.skorMaksimal, 0);

    res.json({
      examPackage: {
        identitas: {
          sekolah,
          tglBuat,
          namaKepsek,
          nipKepsek,
          namaGuru,
          nipGuru,
          mapel,
          kelasSem,
          tahunAjaran,
          peruntukan,
          alokasiWaktu,
          materiList,
          autoAiTp,
          tpInput,
          jenisSoal,
          bentukSoal,
          komposisiBentuk,
          jumlahSoal,
          tingkatKesukaran,
          levelKognitif,
          sertakanStimulus,
          catatanKhusus,
        },
        judulUjian:
          String(parsed.judulUjian ?? '').trim() ||
          `${peruntukan} — ${mapel}`,
        petunjukUmum:
          petunjukUmum.length > 0
            ? petunjukUmum
            : [
                'Berdoalah sebelum mengerjakan soal.',
                'Tuliskan nama dan kelas pada lembar jawaban yang tersedia.',
                'Bacalah setiap soal dan stimulus dengan teliti sebelum menjawab.',
              ],
        kisiKisi,
        daftarSoal,
        rubrikPenilaian: {
          totalSkorMaksimal: Number(rubRaw.totalSkorMaksimal) || sumSoalSkor || 100,
          rumusNilaiAkhir:
            String(rubRaw.rumusNilaiAkhir ?? '').trim() ||
            'Nilai Akhir = (Skor Perolehan / Total Skor Maksimal) × 100',
          pedomanPerBentuk,
          rubrikUraian,
          kriteriaKetuntasan:
            String(rubRaw.kriteriaKetuntasan ?? '').trim() ||
            'Peserta didik dinyatakan tuntas apabila mencapai KKTP mata pelajaran. Siswa di bawah KKTP diberikan program remedial, sedangkan yang telah tuntas diberikan pengayaan.',
        },
      },
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    console.error('Error /api/ai/generate-soal:', mapped.httpStatus, mapped.message);
    res.status(mapped.httpStatus).json({ error: mapped.message });
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({
    error: `Endpoint API tidak ditemukan: ${req.method} ${req.originalUrl}`,
  });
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

if (!process.env.VERCEL && !process.env.VERCEL_ENV) {
  startServer();
}

export default app;
