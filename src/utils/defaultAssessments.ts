import type {
  AssessmentColumn,
  AssessmentType,
  DatabaseState,
} from '../types/curriculum.ts';

interface DefaultAssessmentTemplateItem {
  jenis: AssessmentType;
  nama: string;
  deskripsiTp: string;
}

export function getDefaultAssessmentTemplates(
  semester: string,
): DefaultAssessmentTemplateItem[] {
  const semLabel = semester === 'Genap' ? 'Genap' : 'Ganjil';
  return [
    {
      jenis: 'formatif',
      nama: 'TP 1',
      deskripsiTp: 'penguasaan materi tujuan pembelajaran 1',
    },
    {
      jenis: 'formatif',
      nama: 'TP 2',
      deskripsiTp: 'penguasaan materi tujuan pembelajaran 2',
    },
    {
      jenis: 'sumatif_lm',
      nama: 'LM 1',
      deskripsiTp: 'capaian sumatif lingkup materi 1',
    },
    {
      jenis: 'sumatif_lm',
      nama: 'LM 2',
      deskripsiTp: 'capaian sumatif lingkup materi 2',
    },
    {
      jenis: 'sumatif_tengah',
      nama: `PTS ${semLabel}`,
      deskripsiTp: 'capaian penilaian tengah semester',
    },
    {
      jenis: 'sumatif_akhir',
      nama: `SAS ${semLabel}`,
      deskripsiTp: 'capaian sumatif akhir semester',
    },
  ];
}

export function createDefaultAssessmentsForPair(
  classId: string,
  subjectId: string,
  semester: string,
  makeIdFn: (prefix: string) => string,
): AssessmentColumn[] {
  const today = new Date().toISOString().slice(0, 10);
  return getDefaultAssessmentTemplates(semester).map((tpl) => ({
    id: makeIdFn('as'),
    subjectId,
    classId,
    jenis: tpl.jenis,
    nama: tpl.nama,
    deskripsiTp: tpl.deskripsiTp,
    tanggal: today,
  }));
}

/**
 * Populates standard Kurikulum Merdeka assessment columns (TP 1, TP 2, LM 1, LM 2, PTS, SAS)
 * for any (classId, subjectId) pair that currently has 0 assessment columns.
 * Returns the number of newly created columns.
 */
export function fillMissingAssessmentsForPairs(
  state: DatabaseState,
  makeIdFn: (prefix: string) => string,
  filter?: { classId?: string; subjectId?: string },
): number {
  const existingKeys = new Set(
    state.assessments.map((a) => `${a.classId}__${a.subjectId}`),
  );
  let createdCount = 0;

  for (const cls of state.classes) {
    if (filter?.classId && cls.id !== filter.classId) continue;
    for (const sub of state.subjects) {
      if (filter?.subjectId && sub.id !== filter.subjectId) continue;
      const key = `${cls.id}__${sub.id}`;
      if (!existingKeys.has(key)) {
        const created = createDefaultAssessmentsForPair(
          cls.id,
          sub.id,
          state.config.semester,
          makeIdFn,
        );
        state.assessments.push(...created);
        existingKeys.add(key);
        createdCount += created.length;
      }
    }
  }

  return createdCount;
}

/**
 * Adds a default PTS / STS column to every (classId, subjectId) pair if no
 * sumatif_tengah column exists anywhere in the database yet (one-time migration).
 */
export function backfillMissingPtsColumns(
  state: DatabaseState,
  makeIdFn: (prefix: string) => string,
): number {
  if (state.classes.length === 0 || state.subjects.length === 0) return 0;
  if (state.assessments.some((a) => a.jenis === 'sumatif_tengah')) {
    return 0;
  }

  const semLabel = state.config.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const today = new Date().toISOString().slice(0, 10);
  let createdCount = 0;

  for (const cls of state.classes) {
    for (const sub of state.subjects) {
      state.assessments.push({
        id: makeIdFn('as'),
        subjectId: sub.id,
        classId: cls.id,
        jenis: 'sumatif_tengah',
        nama: `PTS ${semLabel}`,
        deskripsiTp: 'capaian penilaian tengah semester',
        tanggal: today,
      });
      createdCount += 1;
    }
  }

  return createdCount;
}

/**
 * Startup backfill: if any subject has 0 assessments across all classes,
 * or any class has 0 assessments across all subjects, fills all empty
 * (classId, subjectId) pairs so newly added subjects/classes match existing ones.
 * Also runs one-time PTS column migration when no sumatif_tengah exists yet.
 */
export function backfillEmptySubjectsAndClasses(
  state: DatabaseState,
  makeIdFn: (prefix: string) => string,
): number {
  if (state.classes.length === 0 || state.subjects.length === 0) return 0;

  let createdCount = 0;

  const subjectsWithAssessments = new Set(
    state.assessments.map((a) => a.subjectId),
  );
  const classesWithAssessments = new Set(
    state.assessments.map((a) => a.classId),
  );

  const hasCompletelyEmptySubject = state.subjects.some(
    (s) => !subjectsWithAssessments.has(s.id),
  );
  const hasCompletelyEmptyClass = state.classes.some(
    (c) => !classesWithAssessments.has(c.id),
  );

  if (hasCompletelyEmptySubject || hasCompletelyEmptyClass) {
    createdCount += fillMissingAssessmentsForPairs(state, makeIdFn);
  }

  createdCount += backfillMissingPtsColumns(state, makeIdFn);

  return createdCount;
}
