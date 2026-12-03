import type { Student } from '../types/curriculum.ts';

export function normalizeNoAbsen(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return undefined;
  return Math.min(500, Math.round(num));
}

export function sortStudentsByAbsen(students: Student[]): Student[] {
  return [...students].sort((a, b) => {
    const aAbs = normalizeNoAbsen(a.noAbsen);
    const bAbs = normalizeNoAbsen(b.noAbsen);

    if (aAbs !== undefined && bAbs !== undefined && aAbs !== bAbs) {
      return aAbs - bAbs;
    }
    if (aAbs !== undefined && bAbs === undefined) return -1;
    if (aAbs === undefined && bAbs !== undefined) return 1;

    const nameCmp = a.nama.trim().localeCompare(b.nama.trim(), 'id', {
      sensitivity: 'base',
      numeric: true,
    });
    if (nameCmp !== 0) return nameCmp;

    const nisCmp = a.nis.trim().localeCompare(b.nis.trim(), 'id', {
      numeric: true,
    });
    if (nisCmp !== 0) return nisCmp;

    return a.id.localeCompare(b.id);
  });
}

export function getStudentsForClass(
  students: Student[],
  classId: string,
): Student[] {
  return sortStudentsByAbsen(students.filter((s) => s.classId === classId));
}
