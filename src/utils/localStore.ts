import { createInitialState } from '../data/initialSeed.ts';
import { validateAndNormalizeDatabase } from './backupValidation.ts';
import { sortClasses } from './classOrder.ts';
import {
  backfillEmptySubjectsAndClasses,
  fillMissingAssessmentsForPairs,
} from './defaultAssessments.ts';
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
} from '../types/curriculum.ts';

const STORAGE_KEY = 'sikurma_db_v1';
const USERS_STORAGE_KEY = 'sikurma_local_users_v1';
let memoryFallbackDb: DatabaseState | null = null;
let memoryFallbackUsers: StoredLocalUser[] = [];
// In-memory session map for static fallback mode (never written to storage)
const localSessions = new Map<string, string>();

interface StoredLocalUser extends UserAccount {
  passwordHash: string;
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

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashLocalPassword(password: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = toHex(saltBytes);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return `${saltHex}:${toHex(new Uint8Array(bits))}`;
}

async function verifyLocalPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex || saltHex.length % 2 !== 0) return false;
  const saltBytes = new Uint8Array(saltHex.length / 2);
  for (let i = 0; i < saltBytes.length; i++) {
    saltBytes[i] = parseInt(saltHex.slice(i * 2, i * 2 + 2), 16);
  }
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  const actualHex = toHex(new Uint8Array(bits));
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

function toPublicUser(u: StoredLocalUser): UserAccount {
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

function loadLocalUsers(): StoredLocalUser[] {
  try {
    const raw = window.localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return memoryFallbackUsers;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryFallbackUsers = parsed as StoredLocalUser[];
      return memoryFallbackUsers;
    }
    return memoryFallbackUsers;
  } catch {
    return memoryFallbackUsers;
  }
}

function saveLocalUsers(nextUsers: StoredLocalUser[]): void {
  memoryFallbackUsers = nextUsers;
  try {
    window.localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(nextUsers));
  } catch {
    // Ignore storage errors cleanly
  }
}

export function loadLocalDatabase(): DatabaseState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = memoryFallbackDb ?? createInitialState();
      memoryFallbackDb = initial;
      saveLocalDatabase(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as DatabaseState;
    if (
      !parsed ||
      !Array.isArray(parsed.classes) ||
      !Array.isArray(parsed.students) ||
      !Array.isArray(parsed.subjects)
    ) {
      throw new Error('Invalid local state');
    }
    parsed.classes = sortClasses(parsed.classes);
    if (backfillEmptySubjectsAndClasses(parsed, makeId) > 0) {
      saveLocalDatabase(parsed);
    }
    memoryFallbackDb = parsed;
    return parsed;
  } catch {
    if (!memoryFallbackDb) {
      memoryFallbackDb = createInitialState();
    }
    return memoryFallbackDb;
  }
}

export function saveLocalDatabase(state: DatabaseState): void {
  const cleanState: DatabaseState = {
    ...state,
    classes: sortClasses(state.classes),
  };
  delete cleanState.users;
  memoryFallbackDb = cleanState;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanState));
  } catch {
    // Ignore storage quota / restricted iframe errors cleanly
  }
}

export async function executeLocalRequest(
  url: string,
  method: string,
  body?: unknown,
  authToken?: string | null,
): Promise<unknown> {
  const db = loadLocalDatabase();
  const users = loadLocalUsers();

  if (url === '/api/auth/status' && method === 'GET') {
    const hasAdmin = users.some((u) => u.role === 'kurikulum' && u.active);
    return {
      initialized: hasAdmin,
      hasUsers: users.length > 0,
      envPasscodeConfigured: false,
    };
  }

  if (url === '/api/auth/setup-admin' && method === 'POST') {
    const hasAdmin = users.some((u) => u.role === 'kurikulum' && u.active);
    if (hasAdmin) {
      throw new Error('Akun Urusan Kurikulum sudah diaktifkan. Silakan login.');
    }
    const { username, nama, password } = (body ?? {}) as {
      username?: string;
      nama?: string;
      password?: string;
    };
    const cleanUser = normalizeUsername(username);
    const cleanNama = String(nama ?? '').trim().slice(0, 120);
    const rawPass = String(password ?? '');
    if (!isValidUsername(cleanUser)) {
      throw new Error('Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).');
    }
    if (!cleanNama) throw new Error('Nama lengkap wajib diisi.');
    if (rawPass.length < 6) throw new Error('Password minimal 6 karakter.');

    const newAdmin: StoredLocalUser = {
      id: makeId('usr'),
      username: cleanUser,
      nama: cleanNama,
      role: 'kurikulum',
      subjectIds: [],
      waliClassId: '',
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: await hashLocalPassword(rawPass),
    };
    users.push(newAdmin);
    saveLocalUsers(users);
    const token = toHex(crypto.getRandomValues(new Uint8Array(24)));
    localSessions.set(token, newAdmin.id);
    return { token, user: toPublicUser(newAdmin) };
  }

  if (url === '/api/auth/login' && method === 'POST') {
    const { username, password } = (body ?? {}) as {
      username?: string;
      password?: string;
    };
    const cleanUser = normalizeUsername(username);
    const rawPass = String(password ?? '');
    const found = users.find((u) => u.username === cleanUser);
    if (!found || !found.active || !(await verifyLocalPassword(rawPass, found.passwordHash))) {
      throw new Error('Username atau password salah.');
    }
    const token = toHex(crypto.getRandomValues(new Uint8Array(24)));
    localSessions.set(token, found.id);
    return { token, user: toPublicUser(found) };
  }

  const currentUserId = authToken ? localSessions.get(authToken) : undefined;
  const authUser = currentUserId
    ? users.find((u) => u.id === currentUserId && u.active)
    : undefined;
  if (!authUser) {
    throw new Error('Silakan masuk terlebih dahulu.');
  }

  if (url === '/api/auth/me' && method === 'GET') {
    return { user: toPublicUser(authUser) };
  }

  if (url === '/api/auth/change-password' && method === 'POST') {
    const { currentPassword, newPassword } = (body ?? {}) as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !(await verifyLocalPassword(String(currentPassword), authUser.passwordHash))) {
      throw new Error('Password saat ini tidak sesuai.');
    }
    if (!newPassword || String(newPassword).length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }
    const idx = users.findIndex((u) => u.id === authUser.id);
    if (idx === -1) throw new Error('Akun tidak ditemukan.');
    users[idx] = {
      ...users[idx],
      passwordHash: await hashLocalPassword(String(newPassword)),
    };
    saveLocalUsers(users);
    return { ok: true };
  }

  if (url === '/api/users' && method === 'GET') {
    if (authUser.role !== 'kurikulum') throw new Error('Akses khusus akun Urusan Kurikulum.');
    return users.map(toPublicUser);
  }

  if (url === '/api/users' && method === 'POST') {
    if (authUser.role !== 'kurikulum') throw new Error('Akses khusus akun Urusan Kurikulum.');
    const { username, nama, password, role, subjectIds, waliClassId, active } =
      (body ?? {}) as {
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
      throw new Error('Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).');
    }
    if (users.some((u) => u.username === cleanUser)) {
      throw new Error('Username sudah digunakan akun lain.');
    }
    if (!cleanNama) throw new Error('Nama lengkap wajib diisi.');
    if (rawPass.length < 6) throw new Error('Password minimal 6 karakter.');

    const created: StoredLocalUser = {
      id: makeId('usr'),
      username: cleanUser,
      nama: cleanNama,
      role: role === 'kurikulum' ? 'kurikulum' : 'guru',
      subjectIds: Array.isArray(subjectIds)
        ? subjectIds.filter((id) => db.subjects.some((s) => s.id === id))
        : [],
      waliClassId:
        waliClassId && db.classes.some((c) => c.id === waliClassId) ? waliClassId : '',
      active: active !== false,
      createdAt: new Date().toISOString(),
      passwordHash: await hashLocalPassword(rawPass),
    };
    users.push(created);
    saveLocalUsers(users);
    return toPublicUser(created);
  }

  if (url.startsWith('/api/users/') && method === 'PUT') {
    if (authUser.role !== 'kurikulum') throw new Error('Akses khusus akun Urusan Kurikulum.');
    const id = url.replace('/api/users/', '');
    const idx = users.findIndex((u) => u.id === id);
    if (idx === -1) throw new Error('Akun pengguna tidak ditemukan.');
    const { username, nama, newPassword, role, subjectIds, waliClassId, active } =
      (body ?? {}) as {
        username?: string;
        nama?: string;
        newPassword?: string;
        role?: RoleMode;
        subjectIds?: string[];
        waliClassId?: string;
        active?: boolean;
      };
    const target = users[idx];
    const nextUsername = username !== undefined ? normalizeUsername(username) : target.username;
    if (!isValidUsername(nextUsername)) {
      throw new Error('Username harus 3–40 karakter.');
    }
    if (users.some((u) => u.id !== id && u.username === nextUsername)) {
      throw new Error('Username sudah digunakan akun lain.');
    }
    const nextRole: RoleMode =
      role === 'kurikulum' ? 'kurikulum' : role === 'guru' ? 'guru' : target.role;
    const nextActive = active !== undefined ? Boolean(active) : target.active;
    const remainingAdmins = users.filter(
      (u) => u.id !== id && u.role === 'kurikulum' && u.active,
    ).length;
    if (target.role === 'kurikulum' && (nextRole !== 'kurikulum' || !nextActive) && remainingAdmins === 0) {
      throw new Error('Minimal harus ada satu akun Urusan Kurikulum yang aktif.');
    }
    if (authUser.id === id && !nextActive) {
      throw new Error('Anda tidak dapat menonaktifkan akun yang sedang dipakai.');
    }
    let nextHash = target.passwordHash;
    if (newPassword !== undefined && String(newPassword).length > 0) {
      if (String(newPassword).length < 6) throw new Error('Password baru minimal 6 karakter.');
      nextHash = await hashLocalPassword(String(newPassword));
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
    saveLocalUsers(users);
    return toPublicUser(users[idx]);
  }

  if (url.startsWith('/api/users/') && method === 'DELETE') {
    if (authUser.role !== 'kurikulum') throw new Error('Akses khusus akun Urusan Kurikulum.');
    const id = url.replace('/api/users/', '');
    if (authUser.id === id) throw new Error('Tidak dapat menghapus akun yang sedang digunakan.');
    const target = users.find((u) => u.id === id);
    if (!target) throw new Error('Akun pengguna tidak ditemukan.');
    const remainingAdmins = users.filter(
      (u) => u.id !== id && u.role === 'kurikulum' && u.active,
    ).length;
    if (target.role === 'kurikulum' && remainingAdmins === 0) {
      throw new Error('Tidak dapat menghapus satu-satunya akun Urusan Kurikulum.');
    }
    saveLocalUsers(users.filter((u) => u.id !== id));
    return { ok: true };
  }

  if (url === '/api/state' && method === 'GET') {
    return {
      ...db,
      users: authUser.role === 'kurikulum' ? users.map(toPublicUser) : [],
    };
  }

  const isKurikulumOnlyRoute =
    url === '/api/config' ||
    url.startsWith('/api/classes') ||
    url.startsWith('/api/students') ||
    (url.startsWith('/api/subjects') && !url.endsWith('/submit')) ||
    url.startsWith('/api/katrol') ||
    url === '/api/restore';

  if (isKurikulumOnlyRoute && authUser.role !== 'kurikulum') {
    throw new Error('Akses khusus akun Urusan Kurikulum.');
  }

  if (url === '/api/config' && method === 'PUT') {
    const payload = (body ?? {}) as Partial<SchoolConfig>;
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
    saveLocalDatabase(db);
    return db.config;
  }

  if (url === '/api/classes' && method === 'POST') {
    const { nama, tingkat, fase, waliKelas, nipWaliKelas } = (body ?? {}) as Partial<Classroom>;
    if (!nama || !nama.trim()) throw new Error('Nama kelas wajib diisi.');
    const item: Classroom = {
      id: makeId('cls'),
      nama: nama.trim().slice(0, 40),
      tingkat: String(tingkat ?? 'VII').trim().slice(0, 20),
      fase: String(fase ?? db.config.faseDefault).trim().slice(0, 30),
      waliKelas: String(waliKelas ?? '-').trim().slice(0, 100),
      nipWaliKelas: String(nipWaliKelas ?? '').trim().slice(0, 40),
    };
    db.classes = sortClasses([...db.classes, item]);
    fillMissingAssessmentsForPairs(db, makeId, { classId: item.id });
    saveLocalDatabase(db);
    return item;
  }

  if (url.startsWith('/api/classes/') && method === 'PUT') {
    const id = url.replace('/api/classes/', '');
    const idx = db.classes.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Kelas tidak ditemukan.');
    const { nama, tingkat, fase, waliKelas, nipWaliKelas } = (body ?? {}) as Partial<Classroom>;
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
    const updatedClass = db.classes[idx];
    db.classes = sortClasses(db.classes);
    saveLocalDatabase(db);
    return updatedClass;
  }

  if (url.startsWith('/api/classes/') && method === 'DELETE') {
    const id = url.replace('/api/classes/', '');
    db.classes = db.classes.filter((c) => c.id !== id);
    db.students = db.students.filter((s) => s.classId !== id);
    db.assessments = db.assessments.filter((a) => a.classId !== id);
    db.grades = db.grades.filter((g) => g.classId !== id);
    db.subjects = db.subjects.map((sub) => ({
      ...sub,
      submittedClassIds: sub.submittedClassIds.filter((cid) => cid !== id),
    }));
    saveLocalDatabase(db);
    return { ok: true };
  }

  if (url === '/api/students' && method === 'POST') {
    const { nis, nisn, nama, jenisKelamin, classId } = (body ?? {}) as Partial<Student>;
    if (!nama || !nama.trim() || !classId) {
      throw new Error('Nama siswa dan kelas wajib diisi.');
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
    saveLocalDatabase(db);
    return item;
  }

  if (url === '/api/students/bulk' && method === 'POST') {
    const {
      classId,
      autoCreateClasses = true,
      skipDuplicates = true,
      rows,
    } = (body ?? {}) as {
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
      throw new Error('Data siswa tidak boleh kosong.');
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
        const isDup = db.students.some((existing) => {
          if (cleanNisn && existing.nisn && existing.nisn === cleanNisn) return true;
          if (cleanNis && existing.nis && existing.nis === cleanNis && existing.classId === targetClassId) return true;
          return (
            existing.classId === targetClassId &&
            existing.nama.trim().toLowerCase() === cleanName.toLowerCase()
          );
        });
        if (isDup) {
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

    saveLocalDatabase(db);
    return {
      created,
      createdCount: created.length,
      skippedCount,
      createdClassesCount,
    };
  }

  if (url.startsWith('/api/students/') && method === 'PUT') {
    const id = url.replace('/api/students/', '');
    const idx = db.students.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Siswa tidak ditemukan.');
    const { nis, nisn, nama, jenisKelamin, classId } = (body ?? {}) as Partial<Student>;
    db.students[idx] = {
      ...db.students[idx],
      nis: nis !== undefined ? nis.trim().slice(0, 30) : db.students[idx].nis,
      nisn: nisn !== undefined ? nisn.trim().slice(0, 30) : db.students[idx].nisn,
      nama: nama !== undefined ? nama.trim().slice(0, 120) : db.students[idx].nama,
      jenisKelamin: jenisKelamin === 'P' ? 'P' : jenisKelamin === 'L' ? 'L' : db.students[idx].jenisKelamin,
      classId: classId ?? db.students[idx].classId,
    };
    saveLocalDatabase(db);
    return db.students[idx];
  }

  if (url.startsWith('/api/students/') && method === 'DELETE') {
    const id = url.replace('/api/students/', '');
    db.students = db.students.filter((s) => s.id !== id);
    db.grades = db.grades.filter((g) => g.studentId !== id);
    saveLocalDatabase(db);
    return { ok: true };
  }

  if (url === '/api/subjects' && method === 'POST') {
    const payload = (body ?? {}) as Partial<Subject>;
    if (!payload.nama || !payload.nama.trim()) {
      throw new Error('Nama mata pelajaran wajib diisi.');
    }
    const item: Subject = {
      id: makeId('sub'),
      kode: String(payload.kode ?? payload.nama.slice(0, 3).toUpperCase()).trim().slice(0, 12),
      nama: payload.nama.trim().slice(0, 80),
      guruPengampu: String(payload.guruPengampu ?? '-').trim().slice(0, 100),
      nipGuru: String(payload.nipGuru ?? '').trim().slice(0, 30),
      kktp: Math.max(0, Math.min(100, Number(payload.kktp ?? 75))),
      bobotFormatif: Math.max(0, Math.min(100, Number(payload.bobotFormatif ?? 30))),
      bobotSumatifLM: Math.max(0, Math.min(100, Number(payload.bobotSumatifLM ?? 40))),
      bobotSumatifTengah: Math.max(0, Math.min(100, Number(payload.bobotSumatifTengah ?? 0))),
      bobotSumatifAkhir: Math.max(0, Math.min(100, Number(payload.bobotSumatifAkhir ?? 30))),
      submittedClassIds: [],
    };
    db.subjects.push(item);
    fillMissingAssessmentsForPairs(db, makeId, { subjectId: item.id });
    saveLocalDatabase(db);
    return item;
  }

  if (url.endsWith('/submit') && url.startsWith('/api/subjects/') && method === 'POST') {
    const id = url.replace('/api/subjects/', '').replace('/submit', '');
    if (authUser.role === 'guru' && !authUser.subjectIds.includes(id)) {
      throw new Error('Anda tidak memiliki akses setor nilai untuk mata pelajaran ini.');
    }
    const { classId, submitted } = (body ?? {}) as { classId: string; submitted: boolean };
    const idx = db.subjects.findIndex((s) => s.id === id);
    if (idx === -1 || !classId) throw new Error('Mata pelajaran atau kelas tidak ditemukan.');
    const set = new Set(db.subjects[idx].submittedClassIds);
    if (submitted) set.add(classId);
    else set.delete(classId);
    db.subjects[idx].submittedClassIds = Array.from(set);
    saveLocalDatabase(db);
    return db.subjects[idx];
  }

  if (url === '/api/subjects/reorder' && method === 'PUT') {
    const { orderedIds } = (body ?? {}) as { orderedIds?: string[] };
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      throw new Error('Urutan mata pelajaran tidak valid.');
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
    saveLocalDatabase(db);
    return db.subjects;
  }

  if (url.startsWith('/api/subjects/') && method === 'PUT') {
    const id = url.replace('/api/subjects/', '');
    const idx = db.subjects.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Mata pelajaran tidak ditemukan.');
    const payload = (body ?? {}) as Partial<Subject>;
    db.subjects[idx] = {
      ...db.subjects[idx],
      kode: payload.kode !== undefined ? payload.kode.trim().slice(0, 12) : db.subjects[idx].kode,
      nama: payload.nama !== undefined ? payload.nama.trim().slice(0, 80) : db.subjects[idx].nama,
      guruPengampu: payload.guruPengampu !== undefined ? payload.guruPengampu.trim().slice(0, 100) : db.subjects[idx].guruPengampu,
      nipGuru: payload.nipGuru !== undefined ? payload.nipGuru.trim().slice(0, 30) : db.subjects[idx].nipGuru,
      kktp: payload.kktp !== undefined ? Math.max(0, Math.min(100, Number(payload.kktp))) : db.subjects[idx].kktp,
      bobotFormatif: payload.bobotFormatif !== undefined ? Math.max(0, Math.min(100, Number(payload.bobotFormatif))) : db.subjects[idx].bobotFormatif,
      bobotSumatifLM: payload.bobotSumatifLM !== undefined ? Math.max(0, Math.min(100, Number(payload.bobotSumatifLM))) : db.subjects[idx].bobotSumatifLM,
      bobotSumatifTengah: payload.bobotSumatifTengah !== undefined ? Math.max(0, Math.min(100, Number(payload.bobotSumatifTengah))) : db.subjects[idx].bobotSumatifTengah,
      bobotSumatifAkhir: payload.bobotSumatifAkhir !== undefined ? Math.max(0, Math.min(100, Number(payload.bobotSumatifAkhir))) : db.subjects[idx].bobotSumatifAkhir,
    };
    saveLocalDatabase(db);
    return db.subjects[idx];
  }

  if (url.startsWith('/api/subjects/') && method === 'DELETE') {
    const id = url.replace('/api/subjects/', '');
    db.subjects = db.subjects.filter((s) => s.id !== id);
    db.assessments = db.assessments.filter((a) => a.subjectId !== id);
    db.grades = db.grades.filter((g) => g.subjectId !== id);
    saveLocalDatabase(db);
    return { ok: true };
  }

  if (url === '/api/assessments/apply-template' && method === 'POST') {
    const { classId, subjectId, applyAllEmpty } = (body ?? {}) as {
      classId?: string;
      subjectId?: string;
      applyAllEmpty?: boolean;
    };
    if (
      authUser.role === 'guru' &&
      (applyAllEmpty || !subjectId || !authUser.subjectIds.includes(subjectId))
    ) {
      throw new Error('Anda hanya dapat membuat komponen penilaian untuk mata pelajaran yang diampu.');
    }
    const createdCount = fillMissingAssessmentsForPairs(
      db,
      makeId,
      applyAllEmpty ? undefined : { classId, subjectId },
    );
    if (createdCount > 0) {
      saveLocalDatabase(db);
    }
    return { ok: true, createdCount };
  }

  if (url === '/api/assessments' && method === 'POST') {
    const payload = (body ?? {}) as Partial<AssessmentColumn> & {
      applyToAllClasses?: boolean;
    };
    if (!payload.subjectId || !payload.classId || !payload.nama || !payload.nama.trim()) {
      throw new Error('Data komponen penilaian tidak lengkap.');
    }
    if (authUser.role === 'guru' && !authUser.subjectIds.includes(payload.subjectId)) {
      throw new Error('Anda tidak memiliki akses menambah asesmen pada mata pelajaran ini.');
    }
    const jenis =
      payload.jenis === 'formatif' ||
      payload.jenis === 'sumatif_lm' ||
      payload.jenis === 'sumatif_tengah' ||
      payload.jenis === 'sumatif_akhir'
        ? payload.jenis
        : 'formatif';

    const targetClassIds = payload.applyToAllClasses
      ? db.classes.map((c) => c.id)
      : [payload.classId];

    const cleanNama = payload.nama.trim().slice(0, 60);
    const cleanDesc = String(payload.deskripsiTp ?? payload.nama).trim().slice(0, 140);
    const cleanDate = String(payload.tanggal ?? new Date().toISOString().slice(0, 10));

    let firstItem: AssessmentColumn | null = null;
    for (const cid of targetClassIds) {
      const alreadyExists =
        payload.applyToAllClasses &&
        db.assessments.some(
          (a) =>
            a.classId === cid &&
            a.subjectId === payload.subjectId &&
            a.jenis === jenis &&
            a.nama.trim().toLowerCase() === cleanNama.toLowerCase(),
        );
      if (alreadyExists) continue;

      const item: AssessmentColumn = {
        id: makeId('as'),
        subjectId: payload.subjectId,
        classId: cid,
        jenis,
        nama: cleanNama,
        deskripsiTp: cleanDesc,
        tanggal: cleanDate,
      };
      db.assessments.push(item);
      if (!firstItem) firstItem = item;
    }

    saveLocalDatabase(db);
    return firstItem;
  }

  if (url.startsWith('/api/assessments/') && method === 'PUT') {
    const id = url.replace('/api/assessments/', '');
    const idx = db.assessments.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error('Komponen penilaian tidak ditemukan.');
    if (authUser.role === 'guru' && !authUser.subjectIds.includes(db.assessments[idx].subjectId)) {
      throw new Error('Anda tidak memiliki akses mengubah asesmen mata pelajaran ini.');
    }
    const payload = (body ?? {}) as Partial<AssessmentColumn>;
    db.assessments[idx] = {
      ...db.assessments[idx],
      nama: payload.nama !== undefined ? payload.nama.trim().slice(0, 60) : db.assessments[idx].nama,
      deskripsiTp: payload.deskripsiTp !== undefined ? payload.deskripsiTp.trim().slice(0, 140) : db.assessments[idx].deskripsiTp,
      jenis:
        payload.jenis === 'formatif' ||
        payload.jenis === 'sumatif_lm' ||
        payload.jenis === 'sumatif_tengah' ||
        payload.jenis === 'sumatif_akhir'
          ? payload.jenis
          : db.assessments[idx].jenis,
      tanggal: payload.tanggal !== undefined ? String(payload.tanggal) : db.assessments[idx].tanggal,
    };
    saveLocalDatabase(db);
    return db.assessments[idx];
  }

  if (url.startsWith('/api/assessments/') && method === 'DELETE') {
    const id = url.replace('/api/assessments/', '');
    const target = db.assessments.find((a) => a.id === id);
    if (target && authUser.role === 'guru' && !authUser.subjectIds.includes(target.subjectId)) {
      throw new Error('Anda tidak memiliki akses menghapus asesmen mata pelajaran ini.');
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
    saveLocalDatabase(db);
    return { ok: true };
  }

  if (url === '/api/grades/batch' && method === 'PUT') {
    const { classId, subjectId, records } = (body ?? {}) as {
      classId: string;
      subjectId: string;
      records: Array<{
        studentId: string;
        scores: Record<string, number | null>;
        catatanGuru?: string;
      }>;
    };
    if (authUser.role === 'guru' && !authUser.subjectIds.includes(subjectId)) {
      throw new Error('Anda hanya dapat mengisi nilai untuk mata pelajaran yang diampu.');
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
    saveLocalDatabase(db);
    return { ok: true, updatedAt: now };
  }

  if (url === '/api/katrol/apply' && method === 'POST') {
    const {
      classId,
      subjectId,
      metode,
      params,
      updates,
      avgBefore,
      avgAfter,
      appliedBy,
    } = (body ?? {}) as {
      classId: string;
      subjectId: string;
      metode: KatrolMethod;
      params: KatrolParams;
      updates: Array<{ studentId: string; katrolScore: number | null }>;
      avgBefore: number;
      avgAfter: number;
      appliedBy?: string;
    };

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

    saveLocalDatabase(db);
    return { ok: true, log };
  }

  if (url === '/api/katrol/reset' && method === 'POST') {
    const { classId, subjectId } = (body ?? {}) as { classId: string; subjectId: string };
    const now = new Date().toISOString();
    db.grades = db.grades.map((g) => {
      if (g.classId === classId && g.subjectId === subjectId) {
        return { ...g, katrolScore: null, updatedAt: now };
      }
      return g;
    });
    saveLocalDatabase(db);
    return { ok: true };
  }

  if (url === '/api/pts-meta/batch' && method === 'PUT') {
    const { records } = (body ?? {}) as {
      records?: Array<{
        studentId: string;
        sakit?: number;
        izin?: number;
        alpha?: number;
        catatanWali?: string;
      }>;
    };
    if (!Array.isArray(records)) {
      throw new Error('Payload absensi tidak valid.');
    }
    if (authUser.role === 'guru') {
      if (!authUser.waliClassId) {
        throw new Error('Hanya Urusan Kurikulum atau Wali Kelas yang dapat mengubah absensi siswa.');
      }
      const allowedIds = new Set(
        db.students
          .filter((s) => s.classId === authUser.waliClassId)
          .map((s) => s.id),
      );
      if (records.some((r) => r?.studentId && !allowedIds.has(r.studentId))) {
        throw new Error('Anda hanya dapat mengubah absensi untuk kelas perwalian Anda.');
      }
    }
    if (!db.ptsMeta) db.ptsMeta = {};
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
    saveLocalDatabase(db);
    return { ok: true, updatedCount };
  }

  if (url.startsWith('/api/pts-meta/') && method === 'PUT') {
    const studentId = url.replace('/api/pts-meta/', '');
    if (!studentId) throw new Error('Siswa wajib dipilih.');
    if (authUser.role === 'guru') {
      const stu = db.students.find((s) => s.id === studentId);
      if (!authUser.waliClassId || !stu || stu.classId !== authUser.waliClassId) {
        throw new Error('Hanya Wali Kelas yang bersangkutan atau Urusan Kurikulum yang dapat mengubah absensi siswa ini.');
      }
    }
    const payload = (body ?? {}) as {
      sakit?: number;
      izin?: number;
      alpha?: number;
      catatanWali?: string;
    };
    if (!db.ptsMeta) db.ptsMeta = {};
    const entry = {
      sakit: Math.max(0, Math.min(365, Math.round(Number(payload.sakit ?? 0)) || 0)),
      izin: Math.max(0, Math.min(365, Math.round(Number(payload.izin ?? 0)) || 0)),
      alpha: Math.max(0, Math.min(365, Math.round(Number(payload.alpha ?? 0)) || 0)),
      catatanWali: String(payload.catatanWali ?? '').trim().slice(0, 600),
    };
    db.ptsMeta[studentId] = entry;
    saveLocalDatabase(db);
    return entry;
  }

  if (url === '/api/restore' && method === 'POST') {
    const restored = validateAndNormalizeDatabase(body);
    saveLocalDatabase(restored);
    return {
      ok: true,
      counts: {
        classes: restored.classes.length,
        students: restored.students.length,
        subjects: restored.subjects.length,
        grades: restored.grades.length,
      },
    };
  }

  throw new Error('Operasi tidak dikenali.');
}
