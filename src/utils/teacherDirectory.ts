import type { DatabaseState, UserAccount } from '../types/curriculum.ts';

export function normalizeTeacherName(raw?: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned || cleaned === '-') return '';
  return cleaned.toLowerCase();
}

export function normalizeNipValue(raw?: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/^nip\.?\s*:?\s*/i, '')
    .slice(0, 40);
}

export function inferUserNip(user: UserAccount, db: DatabaseState): string {
  const own = normalizeNipValue(user.nip);
  if (own) return own;

  for (const sid of user.subjectIds ?? []) {
    const sub = db.subjects.find((s) => s.id === sid);
    const nip = normalizeNipValue(sub?.nipGuru);
    if (nip) return nip;
  }

  if (user.waliClassId) {
    const cls = db.classes.find((c) => c.id === user.waliClassId);
    const nip = normalizeNipValue(cls?.nipWaliKelas);
    if (nip) return nip;
  }

  const userNameKey = normalizeTeacherName(user.nama);
  if (userNameKey) {
    for (const sub of db.subjects) {
      if (normalizeTeacherName(sub.guruPengampu) === userNameKey) {
        const nip = normalizeNipValue(sub.nipGuru);
        if (nip) return nip;
      }
    }
    for (const cls of db.classes) {
      if (normalizeTeacherName(cls.waliKelas) === userNameKey) {
        const nip = normalizeNipValue(cls.nipWaliKelas);
        if (nip) return nip;
      }
    }
  }

  return '';
}

export interface MasterTeacherOption {
  key: string;
  nama: string;
  nip: string;
  badge: string;
  userId?: string;
  subjectIds: string[];
  waliClassId: string;
}

export function buildMasterTeacherOptions(
  db: DatabaseState,
): MasterTeacherOption[] {
  const map = new Map<string, MasterTeacherOption>();

  const wakaName = String(db.config.wakaKurikulum ?? '').trim();
  const wakaKey = normalizeTeacherName(wakaName);
  if (wakaKey) {
    map.set(wakaKey, {
      key: wakaKey,
      nama: wakaName,
      nip: normalizeNipValue(db.config.nipWakaKurikulum),
      badge: 'Waka Kurikulum',
      subjectIds: [],
      waliClassId: '',
    });
  }

  for (const u of db.users ?? []) {
    const name = u.nama.trim();
    const key = normalizeTeacherName(name);
    if (!key) continue;
    const effectiveNip = inferUserNip(u, db);
    const existing = map.get(key);
    if (existing) {
      existing.userId = u.id;
      if (effectiveNip) existing.nip = effectiveNip;
      for (const sid of u.subjectIds ?? []) {
        if (!existing.subjectIds.includes(sid)) existing.subjectIds.push(sid);
      }
      if (!existing.waliClassId && u.waliClassId) {
        existing.waliClassId = u.waliClassId;
      }
    } else {
      map.set(key, {
        key,
        nama: name,
        nip: effectiveNip,
        badge:
          u.role === 'kurikulum'
            ? 'Kurikulum'
            : u.role === 'kepala_sekolah'
              ? 'Kepala Sekolah'
              : 'Akun Guru',
        userId: u.id,
        subjectIds: [...(u.subjectIds ?? [])],
        waliClassId: u.waliClassId ?? '',
      });
    }
  }

  for (const sub of db.subjects) {
    const name = sub.guruPengampu.trim();
    const key = normalizeTeacherName(name);
    if (!key) continue;
    const subNip = normalizeNipValue(sub.nipGuru);
    const existing = map.get(key);
    if (existing) {
      if (!existing.nip && subNip) existing.nip = subNip;
      if (!existing.subjectIds.includes(sub.id)) existing.subjectIds.push(sub.id);
    } else {
      map.set(key, {
        key,
        nama: name,
        nip: subNip,
        badge: 'Guru Mapel',
        subjectIds: [sub.id],
        waliClassId: '',
      });
    }
  }

  for (const cls of db.classes) {
    const name = cls.waliKelas.trim();
    const key = normalizeTeacherName(name);
    if (!key) continue;
    const clsNip = normalizeNipValue(cls.nipWaliKelas);
    const existing = map.get(key);
    if (existing) {
      if (!existing.nip && clsNip) existing.nip = clsNip;
      if (!existing.waliClassId) existing.waliClassId = cls.id;
    } else {
      map.set(key, {
        key,
        nama: name,
        nip: clsNip,
        badge: 'Wali Kelas',
        subjectIds: [],
        waliClassId: cls.id,
      });
    }
  }

  const ksName = String(db.config.kepalaSekolah ?? '').trim();
  const ksKey = normalizeTeacherName(ksName);
  if (ksKey && !map.has(ksKey)) {
    map.set(ksKey, {
      key: ksKey,
      nama: ksName,
      nip: normalizeNipValue(db.config.nipKepalaSekolah),
      badge: 'Kepala Sekolah',
      subjectIds: [],
      waliClassId: '',
    });
  }

  return Array.from(map.values()).sort((a, b) =>
    a.nama.localeCompare(b.nama, 'id'),
  );
}

export function findMasterTeacherByName(
  db: DatabaseState,
  rawName: string,
): MasterTeacherOption | undefined {
  const key = normalizeTeacherName(rawName);
  if (!key) return undefined;
  return buildMasterTeacherOptions(db).find((t) => t.key === key);
}

export function countTeacherSyncMismatches(db: DatabaseState): number {
  let mismatches = 0;

  const activeSubjectOwners = new Map<string, UserAccount[]>();
  for (const u of db.users ?? []) {
    if (!u.active || u.role !== 'guru') continue;
    for (const sid of u.subjectIds ?? []) {
      const list = activeSubjectOwners.get(sid) ?? [];
      list.push(u);
      activeSubjectOwners.set(sid, list);
    }
  }

  for (const u of db.users ?? []) {
    const savedNip = normalizeNipValue(u.nip);
    const effectiveNip = inferUserNip(u, db);
    if (!savedNip && effectiveNip) {
      mismatches += 1;
    }

    for (const sid of u.subjectIds ?? []) {
      const sub = db.subjects.find((s) => s.id === sid);
      if (!sub) continue;
      const owners = activeSubjectOwners.get(sid) ?? [];
      if (owners.length > 1) {
        const subNameKey = normalizeTeacherName(sub.guruPengampu);
        const matchingOwner = owners.find(
          (o) => normalizeTeacherName(o.nama) === subNameKey,
        );
        if (!matchingOwner && owners[0]?.id === u.id) {
          mismatches += 1;
        } else if (
          matchingOwner?.id === u.id &&
          normalizeNipValue(sub.nipGuru) !== effectiveNip
        ) {
          mismatches += 1;
        }
      } else if (
        sub.guruPengampu.trim() !== u.nama.trim() ||
        normalizeNipValue(sub.nipGuru) !== effectiveNip
      ) {
        mismatches += 1;
      }
    }

    if (u.waliClassId) {
      const cls = db.classes.find((c) => c.id === u.waliClassId);
      if (
        cls &&
        (cls.waliKelas.trim() !== u.nama.trim() ||
          normalizeNipValue(cls.nipWaliKelas) !== effectiveNip)
      ) {
        mismatches += 1;
      }
    }
  }

  // Check Waka Kurikulum & cross-subject/class name-to-NIP consistency
  const canonicalNipByName = new Map<string, string>();
  const wakaKey = normalizeTeacherName(db.config.wakaKurikulum);
  const wakaNip = normalizeNipValue(db.config.nipWakaKurikulum);
  if (wakaKey && wakaNip) canonicalNipByName.set(wakaKey, wakaNip);

  for (const u of db.users ?? []) {
    const key = normalizeTeacherName(u.nama);
    const effectiveNip = inferUserNip(u, db);
    if (key && effectiveNip) canonicalNipByName.set(key, effectiveNip);
  }
  for (const sub of db.subjects) {
    const key = normalizeTeacherName(sub.guruPengampu);
    const nip = normalizeNipValue(sub.nipGuru);
    if (key && nip && !canonicalNipByName.has(key)) {
      canonicalNipByName.set(key, nip);
    }
  }
  for (const cls of db.classes) {
    const key = normalizeTeacherName(cls.waliKelas);
    const nip = normalizeNipValue(cls.nipWaliKelas);
    if (key && nip && !canonicalNipByName.has(key)) {
      canonicalNipByName.set(key, nip);
    }
  }

  for (const sub of db.subjects) {
    const key = normalizeTeacherName(sub.guruPengampu);
    const expectedNip = key ? canonicalNipByName.get(key) ?? '' : '';
    if (expectedNip && normalizeNipValue(sub.nipGuru) !== expectedNip) {
      mismatches += 1;
    }
  }
  for (const cls of db.classes) {
    const key = normalizeTeacherName(cls.waliKelas);
    const expectedNip = key ? canonicalNipByName.get(key) ?? '' : '';
    if (expectedNip && normalizeNipValue(cls.nipWaliKelas) !== expectedNip) {
      mismatches += 1;
    }
  }

  return mismatches;
}
