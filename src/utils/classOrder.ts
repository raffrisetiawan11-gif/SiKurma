import type { Classroom } from '../types/curriculum.ts';

const ROMAN_TO_INT: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
  XI: 11,
  XII: 12,
};

const LEADING_PREFIX_RE = /^(?:(?:kelas|kls)\.?\s*)+/i;
const ROMAN_GRADE_RE =
  /^(XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)(?=$|[\s\-_./\d]|[a-zA-Z](?:$|[\s\-_./\d]))/i;
const ARABIC_GRADE_RE = /^(\d{1,2})(?=$|[\s\-_./a-zA-Z])/i;

interface ParsedClassKey {
  grade: number;
  suffix: string;
  rawName: string;
}

function parseGradeAndSuffix(text: string): { grade: number; suffix: string } | null {
  const cleaned = text.trim().replace(LEADING_PREFIX_RE, '').trim();
  if (!cleaned) return null;

  const romanMatch = cleaned.match(ROMAN_GRADE_RE);
  if (romanMatch) {
    const token = romanMatch[1].toUpperCase();
    const grade = ROMAN_TO_INT[token];
    if (grade !== undefined) {
      const rest = cleaned.slice(romanMatch[0].length).replace(/^[\s\-_./]+/, '');
      return { grade, suffix: rest };
    }
  }

  const arabicMatch = cleaned.match(ARABIC_GRADE_RE);
  if (arabicMatch) {
    const grade = Number(arabicMatch[1]);
    if (Number.isInteger(grade) && grade >= 1 && grade <= 12) {
      const rest = cleaned.slice(arabicMatch[0].length).replace(/^[\s\-_./]+/, '');
      return { grade, suffix: rest };
    }
  }

  return null;
}

function parseClassKey(nama: string, tingkat?: string): ParsedClassKey {
  const rawName = (nama ?? '').trim();
  const fromName = parseGradeAndSuffix(rawName);
  if (fromName) {
    return { grade: fromName.grade, suffix: fromName.suffix, rawName };
  }

  const fromTingkat = tingkat ? parseGradeAndSuffix(tingkat) : null;
  if (fromTingkat) {
    return { grade: fromTingkat.grade, suffix: rawName, rawName };
  }

  return { grade: Number.MAX_SAFE_INTEGER, suffix: rawName, rawName };
}

/**
 * Compare two class names so Roman & Arabic grades always order ascending:
 * VII (7) -> VIII (8) -> IX (9), then natural suffix order (A, B, C / 1, 2, 10).
 */
export function compareClassNames(a: string, b: string): number {
  const ka = parseClassKey(a);
  const kb = parseClassKey(b);
  if (ka.grade !== kb.grade) return ka.grade - kb.grade;

  const suffixCmp = ka.suffix.localeCompare(kb.suffix, 'id', {
    numeric: true,
    sensitivity: 'base',
  });
  if (suffixCmp !== 0) return suffixCmp;

  return ka.rawName.localeCompare(kb.rawName, 'id', {
    numeric: true,
    sensitivity: 'base',
  });
}

/**
 * Compare two Classroom objects strictly starting from VII (7) -> VIII (8) -> IX (9),
 * then by class suffix (A, B, C, ...), then deterministically by id.
 */
export function compareClasses(
  a: Pick<Classroom, 'id' | 'nama' | 'tingkat'>,
  b: Pick<Classroom, 'id' | 'nama' | 'tingkat'>,
): number {
  const ka = parseClassKey(a.nama, a.tingkat);
  const kb = parseClassKey(b.nama, b.tingkat);
  if (ka.grade !== kb.grade) return ka.grade - kb.grade;

  const suffixCmp = ka.suffix.localeCompare(kb.suffix, 'id', {
    numeric: true,
    sensitivity: 'base',
  });
  if (suffixCmp !== 0) return suffixCmp;

  const nameCmp = ka.rawName.localeCompare(kb.rawName, 'id', {
    numeric: true,
    sensitivity: 'base',
  });
  if (nameCmp !== 0) return nameCmp;

  return a.id.localeCompare(b.id, 'id', { numeric: true, sensitivity: 'base' });
}

/**
 * Return a new array of classrooms sorted strictly from VII -> VIII -> IX.
 */
export function sortClasses<T extends Pick<Classroom, 'id' | 'nama' | 'tingkat'>>(
  classes: readonly T[],
): T[] {
  return [...classes].sort(compareClasses);
}
