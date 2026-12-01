import { createInitialState } from '../data/initialSeed.ts';
import { validateAndNormalizeDatabase } from './backupValidation.ts';
import type {
  AssessmentColumn,
  Classroom,
  DatabaseState,
  KatrolLog,
  KatrolMethod,
  KatrolParams,
  SchoolConfig,
  Student,
  Subject,
} from '../types/curriculum.ts';

const STORAGE_KEY = 'sikurma_db_v1';
let memoryFallbackDb: DatabaseState | null = null;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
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
  memoryFallbackDb = state;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / restricted iframe errors cleanly
  }
}

export function executeLocalRequest(
  url: string,
  method: string,
  body?: unknown,
): unknown {
  const db = loadLocalDatabase();

  if (url === '/api/state' && method === 'GET') {
    return db;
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
      wakaKurikulum: String(payload.wakaKurikulum ?? db.config.wakaKurikulum).trim().slice(0, 120),
    };
    saveLocalDatabase(db);
    return db.config;
  }

  if (url === '/api/classes' && method === 'POST') {
    const { nama, tingkat, fase, waliKelas } = (body ?? {}) as Partial<Classroom>;
    if (!nama || !nama.trim()) throw new Error('Nama kelas wajib diisi.');
    const item: Classroom = {
      id: makeId('cls'),
      nama: nama.trim().slice(0, 40),
      tingkat: String(tingkat ?? 'VII').trim().slice(0, 20),
      fase: String(fase ?? db.config.faseDefault).trim().slice(0, 30),
      waliKelas: String(waliKelas ?? '-').trim().slice(0, 100),
    };
    db.classes.push(item);
    saveLocalDatabase(db);
    return item;
  }

  if (url.startsWith('/api/classes/') && method === 'PUT') {
    const id = url.replace('/api/classes/', '');
    const idx = db.classes.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Kelas tidak ditemukan.');
    const { nama, tingkat, fase, waliKelas } = (body ?? {}) as Partial<Classroom>;
    db.classes[idx] = {
      ...db.classes[idx],
      nama: nama !== undefined ? nama.trim().slice(0, 40) : db.classes[idx].nama,
      tingkat: tingkat !== undefined ? tingkat.trim().slice(0, 20) : db.classes[idx].tingkat,
      fase: fase !== undefined ? fase.trim().slice(0, 30) : db.classes[idx].fase,
      waliKelas: waliKelas !== undefined ? waliKelas.trim().slice(0, 100) : db.classes[idx].waliKelas,
    };
    saveLocalDatabase(db);
    return db.classes[idx];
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
      bobotSumatifAkhir: Math.max(0, Math.min(100, Number(payload.bobotSumatifAkhir ?? 30))),
      submittedClassIds: [],
    };
    db.subjects.push(item);
    saveLocalDatabase(db);
    return item;
  }

  if (url.endsWith('/submit') && url.startsWith('/api/subjects/') && method === 'POST') {
    const id = url.replace('/api/subjects/', '').replace('/submit', '');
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

  if (url === '/api/assessments' && method === 'POST') {
    const payload = (body ?? {}) as Partial<AssessmentColumn>;
    if (!payload.subjectId || !payload.classId || !payload.nama || !payload.nama.trim()) {
      throw new Error('Data komponen penilaian tidak lengkap.');
    }
    const jenis =
      payload.jenis === 'formatif' || payload.jenis === 'sumatif_lm' || payload.jenis === 'sumatif_akhir'
        ? payload.jenis
        : 'formatif';
    const item: AssessmentColumn = {
      id: makeId('as'),
      subjectId: payload.subjectId,
      classId: payload.classId,
      jenis,
      nama: payload.nama.trim().slice(0, 60),
      deskripsiTp: String(payload.deskripsiTp ?? payload.nama).trim().slice(0, 140),
      tanggal: String(payload.tanggal ?? new Date().toISOString().slice(0, 10)),
    };
    db.assessments.push(item);
    saveLocalDatabase(db);
    return item;
  }

  if (url.startsWith('/api/assessments/') && method === 'PUT') {
    const id = url.replace('/api/assessments/', '');
    const idx = db.assessments.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error('Komponen penilaian tidak ditemukan.');
    const payload = (body ?? {}) as Partial<AssessmentColumn>;
    db.assessments[idx] = {
      ...db.assessments[idx],
      nama: payload.nama !== undefined ? payload.nama.trim().slice(0, 60) : db.assessments[idx].nama,
      deskripsiTp: payload.deskripsiTp !== undefined ? payload.deskripsiTp.trim().slice(0, 140) : db.assessments[idx].deskripsiTp,
      jenis:
        payload.jenis === 'formatif' || payload.jenis === 'sumatif_lm' || payload.jenis === 'sumatif_akhir'
          ? payload.jenis
          : db.assessments[idx].jenis,
      tanggal: payload.tanggal !== undefined ? String(payload.tanggal) : db.assessments[idx].tanggal,
    };
    saveLocalDatabase(db);
    return db.assessments[idx];
  }

  if (url.startsWith('/api/assessments/') && method === 'DELETE') {
    const id = url.replace('/api/assessments/', '');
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
