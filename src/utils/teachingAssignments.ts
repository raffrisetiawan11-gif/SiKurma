import type {
  Classroom,
  DatabaseState,
  Subject,
  UserAccount,
} from '../types/curriculum.ts';
import { sortClasses } from './classOrder.ts';
import { inferUserNip, normalizeTeacherName } from './teacherDirectory.ts';

export function makeTeachingPairId(classId: string, subjectId: string): string {
  return `${classId}__${subjectId}`;
}

export function hasExplicitTeachingAssignments(
  user?: Pick<UserAccount, 'teachingAssignments'> | null,
): boolean {
  return Array.isArray(user?.teachingAssignments);
}

/**
 * Parse `teachingAssignments` (`classId__subjectId`) into a map keyed by `subjectId -> classId[]`.
 * When `teachingAssignments` is `undefined` (legacy account), falls back to assigning
 * all `allClassIds` to each subject in `fallbackSubjectIds`.
 */
export function buildSubjectClassMap(
  teachingAssignments: string[] | undefined,
  fallbackSubjectIds: string[] = [],
  classes: Classroom[] = [],
  subjects: Subject[] = [],
): Record<string, string[]> {
  const validClassIds = new Set(classes.map((c) => c.id));
  const validSubjectIds = new Set(subjects.map((s) => s.id));
  const hasKnownCatalog = validClassIds.size > 0 && validSubjectIds.size > 0;
  const result: Record<string, string[]> = {};

  if (!Array.isArray(teachingAssignments)) {
    const allClassIds = classes.map((c) => c.id);
    for (const sid of fallbackSubjectIds) {
      if (!sid) continue;
      if (hasKnownCatalog && !validSubjectIds.has(sid)) continue;
      result[sid] = [...allClassIds];
    }
    return result;
  }

  for (const pair of teachingAssignments) {
    if (typeof pair !== 'string') continue;
    let matchedClassId = '';
    let matchedSubjectId = '';

    if (hasKnownCatalog) {
      for (const cls of classes) {
        const prefix = `${cls.id}__`;
        if (pair.startsWith(prefix)) {
          const candidateSub = pair.slice(prefix.length);
          if (validSubjectIds.has(candidateSub)) {
            matchedClassId = cls.id;
            matchedSubjectId = candidateSub;
            break;
          }
        }
      }
    }

    if (!matchedClassId || !matchedSubjectId) {
      const sepIdx = pair.indexOf('__');
      if (sepIdx > 0) {
        matchedClassId = pair.slice(0, sepIdx);
        matchedSubjectId = pair.slice(sepIdx + 2);
      }
    }

    if (!matchedClassId || !matchedSubjectId) continue;
    if (hasKnownCatalog) {
      if (!validClassIds.has(matchedClassId) || !validSubjectIds.has(matchedSubjectId)) {
        continue;
      }
    }

    const list = result[matchedSubjectId] ?? [];
    if (!list.includes(matchedClassId)) {
      list.push(matchedClassId);
      result[matchedSubjectId] = list;
    }
  }

  return result;
}

/**
 * Serialize a `subjectId -> classId[]` map into bounded `teachingAssignments` & derived `subjectIds`.
 */
export function serializeSubjectClassMap(
  subjectClassMap: Record<string, string[]>,
  classes: Classroom[] = [],
  subjects: Subject[] = [],
): { teachingAssignments: string[]; subjectIds: string[] } {
  const validClassOrder = sortClasses(classes).map((c) => c.id);
  const validSubjectOrder = subjects.map((s) => s.id);
  const pairSet = new Set<string>();
  const subjectSet = new Set<string>();

  const orderedSubjectIds =
    validSubjectOrder.length > 0
      ? [
          ...validSubjectOrder.filter((sid) => sid in subjectClassMap),
          ...Object.keys(subjectClassMap).filter((sid) => !validSubjectOrder.includes(sid)),
        ]
      : Object.keys(subjectClassMap);

  for (const sid of orderedSubjectIds) {
    const rawClasses = subjectClassMap[sid] ?? [];
    if (rawClasses.length === 0) continue;
    const orderedClassIds =
      validClassOrder.length > 0
        ? [
            ...validClassOrder.filter((cid) => rawClasses.includes(cid)),
            ...rawClasses.filter((cid) => cid && !validClassOrder.includes(cid)),
          ]
        : rawClasses;

    for (const cid of orderedClassIds) {
      if (!cid || !sid) continue;
      pairSet.add(makeTeachingPairId(cid, sid));
      subjectSet.add(sid);
    }
  }

  return {
    teachingAssignments: Array.from(pairSet).slice(0, 300),
    subjectIds: Array.from(subjectSet).slice(0, 50),
  };
}

export function canUserAccessSubject(
  user: UserAccount | null | undefined,
  subjectId: string,
): boolean {
  if (!user || user.role === 'kurikulum' || user.role === 'kepala_sekolah') return true;
  if (!subjectId) return false;
  if (Array.isArray(user.teachingAssignments)) {
    const suffix = `__${subjectId}`;
    return user.teachingAssignments.some((pair) => pair.endsWith(suffix));
  }
  return (user.subjectIds ?? []).includes(subjectId);
}

export function canUserAccessClassSubject(
  user: UserAccount | null | undefined,
  classId: string,
  subjectId: string,
): boolean {
  if (!user || user.role === 'kurikulum' || user.role === 'kepala_sekolah') return true;
  if (!classId || !subjectId) return false;
  if (Array.isArray(user.teachingAssignments)) {
    return user.teachingAssignments.includes(makeTeachingPairId(classId, subjectId));
  }
  return (user.subjectIds ?? []).includes(subjectId);
}

export function getAllowedSubjectsForUser(
  user: UserAccount | null | undefined,
  subjects: Subject[],
  classId?: string,
): Subject[] {
  if (!user || user.role === 'kurikulum' || user.role === 'kepala_sekolah') return subjects;
  if (classId) {
    return subjects.filter((s) => canUserAccessClassSubject(user, classId, s.id));
  }
  return subjects.filter((s) => canUserAccessSubject(user, s.id));
}

export function getAllowedClassesForUserSubject(
  user: UserAccount | null | undefined,
  classes: Classroom[],
  subjectId?: string,
): Classroom[] {
  const ordered = sortClasses(classes);
  if (!user || user.role === 'kurikulum' || user.role === 'kepala_sekolah') return ordered;
  if (subjectId) {
    return ordered.filter((c) => canUserAccessClassSubject(user, c.id, subjectId));
  }
  if (Array.isArray(user.teachingAssignments)) {
    return ordered.filter((c) => {
      const prefix = `${c.id}__`;
      return user.teachingAssignments!.some((pair) => pair.startsWith(prefix));
    });
  }
  return (user.subjectIds ?? []).length > 0 ? ordered : [];
}

/**
 * Find a valid `(classId, subjectId)` pair for a guru user, preferring `preferredClassId` / `preferredSubjectId`
 * when permitted, or `user.waliClassId` as tie-breaker.
 */
export function resolveValidClassSubjectPair(
  user: UserAccount | null | undefined,
  classes: Classroom[],
  subjects: Subject[],
  preferredClassId?: string,
  preferredSubjectId?: string,
): { classId: string; subjectId: string } {
  const fallbackClass = classes[0]?.id ?? '';
  const fallbackSubject = subjects[0]?.id ?? '';

  if (!user || user.role === 'kurikulum' || user.role === 'kepala_sekolah') {
    return {
      classId: classes.some((c) => c.id === preferredClassId)
        ? preferredClassId!
        : fallbackClass,
      subjectId: subjects.some((s) => s.id === preferredSubjectId)
        ? preferredSubjectId!
        : fallbackSubject,
    };
  }

  // Build ordered valid pairs
  const validPairs: Array<{ classId: string; subjectId: string }> = [];
  for (const sub of subjects) {
    for (const cls of classes) {
      if (canUserAccessClassSubject(user, cls.id, sub.id)) {
        validPairs.push({ classId: cls.id, subjectId: sub.id });
      }
    }
  }

  if (validPairs.length === 0) {
    return {
      classId:
        (preferredClassId && classes.some((c) => c.id === preferredClassId)
          ? preferredClassId
          : user.waliClassId && classes.some((c) => c.id === user.waliClassId)
            ? user.waliClassId
            : fallbackClass) || '',
      subjectId: '',
    };
  }

  if (
    preferredClassId &&
    preferredSubjectId &&
    validPairs.some(
      (p) => p.classId === preferredClassId && p.subjectId === preferredSubjectId,
    )
  ) {
    return { classId: preferredClassId, subjectId: preferredSubjectId };
  }

  if (preferredSubjectId) {
    const bySub = validPairs.find((p) => p.subjectId === preferredSubjectId);
    if (bySub) return bySub;
  }

  if (preferredClassId) {
    const byCls = validPairs.find((p) => p.classId === preferredClassId);
    if (byCls) return byCls;
  }

  if (user.waliClassId) {
    const byWali = validPairs.find((p) => p.classId === user.waliClassId);
    if (byWali) return byWali;
  }

  return validPairs[0];
}

/**
 * Resolve the display teacher (name + NIP) for a `(classId, subject)` pair.
 * If an active guru account has an explicit per-class assignment for `(classId, subject.id)`,
 * prefer that teacher over the subject catalog's default `guruPengampu`.
 */
export function resolveTeacherForClassSubject(
  db: DatabaseState,
  subject: Subject,
  classId: string,
): { nama: string; nip: string } {
  const users = db.users ?? [];
  const pairId = makeTeachingPairId(classId, subject.id);

  const explicitOwners = users.filter(
    (u) =>
      u.active &&
      u.role === 'guru' &&
      Array.isArray(u.teachingAssignments) &&
      u.teachingAssignments.includes(pairId),
  );

  if (explicitOwners.length > 0) {
    const defaultKey = normalizeTeacherName(subject.guruPengampu);
    const chosen =
      explicitOwners.find((u) => normalizeTeacherName(u.nama) === defaultKey) ??
      explicitOwners[0];
    return {
      nama: chosen.nama.trim() || subject.guruPengampu,
      nip: inferUserNip(chosen, db) || subject.nipGuru || '',
    };
  }

  return {
    nama: subject.guruPengampu,
    nip: subject.nipGuru,
  };
}
