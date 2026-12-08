# SiKurma Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Verified Google Identity Gate**: No unauthenticated or unverified-email account (`request.auth.token.email_verified != true`) may read or write any document in Firestore.
2. **Closed Staff Enrollment**: Arbitrary signed-in Google users outside the school cannot read student rosters, grades, or school config. Read access (`allow get`) requires either bootstrapped/explicit Kurikulum admin (`isAdmin()`) or an active claimed `userProfiles/{uid}` linked to an active admin-created `staffAccess/{inviteId}`.
3. **Zero Privilege Escalation**: A non-admin user cannot self-assign `role: 'kurikulum'`, expand `subjectIds`, assign `waliClassId`, or create/modify `/admins/{uid}` without an existing active admin-signed `staffAccess/{inviteId}` matching their exact `request.auth.token.email.lower()`.
4. **PII Isolation & Zero List Scraping**: `allow list` is explicitly `false` on all collections. PII (`email` in `userProfiles/{uid}`, `staffAccess/{inviteId}`, `schoolStaff/directory`) is readable only by the document owner (`uid == request.auth.uid` or verified email match on `staffAccess`) or `isAdmin()`.
5. **Subject & Homeroom Ownership Boundaries**:
   - `subjectData/{subjectId}` may only be modified by `isAdmin()` or a teacher whose authoritative `staffAccess.subjectIds` includes `subjectId` (for `assessments`, `submittedClassIds`, and `weights`).
   - `classPtsMeta/{classId}` may only be modified by `isAdmin()` or the assigned Wali Kelas (`staffAccess.waliClassId == classId`).
   - `classSubjectGrades/{pairId}` strictly requires `pairId == classId + '__' + subjectId`. Guru Mapel may only mutate `records` and `updatedAt` for their assigned `subjectId` and cannot modify `katrolScores`, `classId`, or `subjectId`.
6. **Temporal & Key Integrity**: Every create/update validates `updatedAt == request.time` (and `createdAt == request.time` on create), enforces exact allowed keys via `hasAll`/`hasOnly` on create and `affectedKeys().hasOnly(...)` on update, and validates all path IDs via `^[a-zA-Z0-9_\-]+$`.
7. **Teacher Journal Ownership & Query Enforcement (`teacherJournals/{journalId}`)**:
   - `guruUid` must strictly match `request.auth.uid` on create and remain immutable on update.
   - A teacher may only `create`, `list`, `get`, `update`, or `delete` journals for their assigned `subjectIds` (verified against authoritative `staffAccess.subjectIds`), while `isAdmin()` (Kurikulum) can view/manage all school journals.
   - `absentStudents` is strictly bounded (`size() <= 60`) with map-type first-element check, `fotoDataUrl` is bounded (`size() <= 220000`), optional `catatanKendala` & `refleksiTindakLanjut` are bounded (`<= 1000`), and `tanggal` matches `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`.
8. **Daily Attendance Sync Boundary (`classDailyAttendance/{pairId}`)**:
   - Keyed strictly by `{classId}__{YYYY-MM-DD}` (`pairId == classId + '__' + tanggal`) for an existing class.
   - Readable (`get`, `list`) only by verified active staff (`isActiveStaff()`) so subject teachers' daily journals can auto-pull S/I/A absences; writable (`create`, `update`) only by Kurikulum admin or the assigned Wali Kelas (`isWaliOfClass(classId)`), with `recordedByUid == request.auth.uid`.
9. **Teaching Module Archive Ownership (`teachingModules/{moduleId}`)**:
   - `guruUid` must strictly match `request.auth.uid` on create and remain immutable on update.
   - Teachers may only create, query, read, update, or delete modules for their assigned `subjectIds`, while Kurikulum admins can manage all modules.
10. **Cloud Master CP & TP Bank (`subjectCurriculum/{subjectId}`)**:
   - Readable (`get`) by active school staff (`isActiveStaff()`); `allow list` is explicitly `false` (no collection scraping).
   - Writable (`create`, `update`) only by `isAdmin()` (Kurikulum) or a verified teacher assigned to `subjectId` (`isGuruOfSubject(subjectId)`), with `cpFaseD` bounded (`<= 4000`), `tps` list bounded (`<= 150` map entries), `subjectId == documentId`, and server timestamp enforcement (`updatedAt == request.time`).

## 2. The "Dirty Dozen" Attack Payloads

1. **Unverified / Unauthenticated Read (`school/config`)**: Stranger or unverified token attempts `get` on `school/config` -> `PERMISSION_DENIED`.
2. **Collection Scraping (`list` on `userProfiles`, `staffAccess`, `classStudents`, `classSubjectGrades`)**: Authenticated user attempts `getDocs(collection(...))` -> `PERMISSION_DENIED`.
3. **Self-Assigned Kurikulum Privilege Escalation (`userProfiles/{uid}`)**: Non-admin user attempts `create` on `userProfiles/{uid}` with `role: 'kurikulum'` when their `staffAccess` specifies `role: 'guru'` -> `PERMISSION_DENIED`.
4. **Cross-User PII Read (`userProfiles/{otherUid}` & `schoolStaff/directory`)**: Guru attempts `get` on another teacher's `userProfiles/{otherUid}` or `schoolStaff/directory` -> `PERMISSION_DENIED`.
5. **Email Spoofing / Uninvited Claim (`staffAccess/{otherHash}`)**: Attacker attempts `get` on another email's `staffAccess` or attempts `create` on `userProfiles/{uid}` with `email_verified: false` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection (`school/config` / `classSubjectGrades` / `teacherJournals`)**: Authenticated admin or teacher includes a ghost key `isVerified: true` in `create` or `update` -> `PERMISSION_DENIED`.
7. **Unauthorized Subject Grade & Journal Tampering (`classSubjectGrades/cls-7a__sub-mat`, `teacherJournals/{id}`)**: Guru Bahasa Indonesia attempts `update` or `create` on Matematika grades or journals -> `PERMISSION_DENIED`.
8. **Teacher Tampering with Katrol Override (`classSubjectGrades/cls-7a__sub-bind`)**: Guru Bahasa Indonesia attempts `update` including `katrolScores` -> `PERMISSION_DENIED`.
9. **Unauthorized Homeroom Attendance Edit (`classPtsMeta/cls-7b`)**: Guru who is Wali Kelas `cls-7a` (not `cls-7b`) attempts `update` on `classPtsMeta/cls-7b` -> `PERMISSION_DENIED`.
10. **Instant Revocation Enforcement**: Teacher deactivated in `staffAccess/{inviteId}` (`active: false`) attempts `get` on `classStudents/cls-7a` or `update` on `classSubjectGrades` -> `PERMISSION_DENIED`.
11. **Path ID Poisoning & Composite ID Mismatch**: Attempt `create` on `classSubjectGrades/bad..id` or `classSubjectGrades/cls-7a__sub-mat` with payload `subjectId: 'sub-bind'` -> `PERMISSION_DENIED`.
12. **Client-Forged Timestamp & Journal Owner Spoofing**: Attempt write with backdated timestamp instead of `request.time`, or create a journal with `guruUid` set to another teacher's UID, or an oversized `fotoDataUrl` (> 220 KB) -> `PERMISSION_DENIED`.
