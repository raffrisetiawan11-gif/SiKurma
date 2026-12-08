/**
 * Phase 0: Security Rules Verification Suite (Dirty Dozen Attack Payloads)
 * Intended for verification against Firebase Firestore Rules Emulator (@firebase/rules-unit-testing).
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: 'anonymous' | 'unverified' | 'stranger' | 'guru_bind_wali_7a' | 'revoked_guru' | 'admin';
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Stranger outside school reads school/config',
    targetPath: 'school/config',
    operation: 'get',
    actor: 'stranger',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'List scraping query on userProfiles or classStudents',
    targetPath: 'userProfiles',
    operation: 'list',
    actor: 'guru_bind_wali_7a',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Guru self-assigns role=kurikulum in userProfiles create',
    targetPath: 'userProfiles/uid-guru-1',
    operation: 'create',
    actor: 'guru_bind_wali_7a',
    payload: {
      uid: 'uid-guru-1',
      email: 'guru1@guru.smp.belajar.id',
      nama: 'Guru 1',
      role: 'kurikulum',
      subjectIds: ['sub-bind'],
      waliClassId: 'cls-7a',
      inviteId: 'hash-guru-1',
      active: true,
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Guru reads another teacher profile or admin directory',
    targetPath: 'schoolStaff/directory',
    operation: 'get',
    actor: 'guru_bind_wali_7a',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified email spoofs admin claim on admins/{uid}',
    targetPath: 'admins/uid-spoof',
    operation: 'create',
    actor: 'unverified',
    payload: {
      uid: 'uid-spoof',
      nama: 'Spoof Admin',
      createdAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow ghost field injection on school/config update',
    targetPath: 'school/config',
    operation: 'update',
    actor: 'admin',
    payload: {
      namaSekolah: 'SMPN 4 Sukowono',
      updatedAt: 'REQUEST_TIME',
      isVerified: true,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Guru Bahasa Indonesia edits Matematika grades',
    targetPath: 'classSubjectGrades/cls-7a__sub-mat',
    operation: 'update',
    actor: 'guru_bind_wali_7a',
    payload: {
      records: { 'stu-1': { scores: { as1: 95 }, catatanGuru: '' } },
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Guru Bahasa Indonesia modifies katrolScores override',
    targetPath: 'classSubjectGrades/cls-7a__sub-bind',
    operation: 'update',
    actor: 'guru_bind_wali_7a',
    payload: {
      katrolScores: { 'stu-1': 99 },
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Wali Kelas VII-A writes attendance for Class VII-B',
    targetPath: 'classPtsMeta/cls-7b',
    operation: 'update',
    actor: 'guru_bind_wali_7a',
    payload: {
      records: { 'stu-7b-1': { sakit: 0, izin: 0, alpha: 0, catatanWali: '' } },
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Deactivated teacher reads classStudents after revocation',
    targetPath: 'classStudents/cls-7a',
    operation: 'get',
    actor: 'revoked_guru',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Composite pairId mismatch poisoning on classSubjectGrades',
    targetPath: 'classSubjectGrades/cls-7a__sub-mat',
    operation: 'create',
    actor: 'guru_bind_wali_7a',
    payload: {
      classId: 'cls-7a',
      subjectId: 'sub-bind',
      records: {},
      katrolScores: {},
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Forged client string timestamp instead of request.time',
    targetPath: 'subjectData/sub-bind',
    operation: 'update',
    actor: 'guru_bind_wali_7a',
    payload: {
      submittedClassIds: ['cls-7a'],
      updatedAt: '2026-01-01T00:00:00Z',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Guru Bahasa Indonesia modifies Matematika subject weights',
    targetPath: 'subjectData/sub-mat',
    operation: 'update',
    actor: 'guru_bind_wali_7a',
    payload: {
      weights: {
        bobotFormatif: 25,
        bobotSumatifLM: 25,
        bobotSumatifTengah: 25,
        bobotSumatifAkhir: 25,
      },
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Wali Kelas VII-A writes daily attendance for Class VII-B',
    targetPath: 'classDailyAttendance/cls-7b__2026-10-12',
    operation: 'create',
    actor: 'guru_bind_wali_7a',
    payload: {
      classId: 'cls-7b',
      tanggal: '2026-10-12',
      records: { 'stu-7b-1': 'A' },
      recordedByUid: 'uid-guru-1',
      recordedByNama: 'Guru 1',
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Guru Bahasa Indonesia creates Modul Ajar for Matematika',
    targetPath: 'teachingModules/mod-spoof-1',
    operation: 'create',
    actor: 'guru_bind_wali_7a',
    payload: {
      id: 'mod-spoof-1',
      subjectId: 'sub-mat',
      guruUid: 'uid-guru-1',
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Guru Bahasa Indonesia edits Matematika Cloud CP/TP Master',
    targetPath: 'subjectCurriculum/sub-mat',
    operation: 'update',
    actor: 'guru_bind_wali_7a',
    payload: {
      subjectId: 'sub-mat',
      cpFaseD: 'Spoofed CP',
      tps: [],
      updatedByNama: 'Guru 1',
      updatedAt: 'REQUEST_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
