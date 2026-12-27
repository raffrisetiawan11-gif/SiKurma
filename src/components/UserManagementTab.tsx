import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../services/firestoreSync.ts';
import type {
  DatabaseState,
  RoleMode,
  SchoolConfig,
  UserAccount,
} from '../types/curriculum.ts';
import {
  buildSubjectClassMap,
  hasExplicitTeachingAssignments,
  serializeSubjectClassMap,
} from '../utils/teachingAssignments.ts';
import {
  countTeacherSyncMismatches,
  inferUserNip,
  normalizeNipValue,
  normalizeTeacherName,
} from '../utils/teacherDirectory.ts';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

interface UserManagementTabProps {
  db: DatabaseState;
  users: UserAccount[];
  currentUser: UserAccount | null;
  onUpdateConfig: (cfg: SchoolConfig) => Promise<void>;
  onCreateUser: (payload: {
    email: string;
    nama: string;
    nip?: string;
    role: RoleMode;
    subjectIds: string[];
    teachingAssignments?: string[];
    waliClassId: string;
    isKokurikulerCoordinator?: boolean;
    isEkstrakurikulerCoordinator?: boolean;
    active: boolean;
    syncToCatalog?: boolean;
  }) => Promise<void>;
  onUpdateUser: (
    id: string,
    payload: {
      nama?: string;
      nip?: string;
      role?: RoleMode;
      subjectIds?: string[];
      teachingAssignments?: string[];
      waliClassId?: string;
      isKokurikulerCoordinator?: boolean;
      isEkstrakurikulerCoordinator?: boolean;
      active?: boolean;
      syncToCatalog?: boolean;
    },
  ) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
  onSyncTeachers: () => Promise<void>;
}

interface TeacherPreset {
  nama: string;
  nip: string;
  subjectIds: string[];
  waliClassId: string;
  labels: string[];
}

export function UserManagementTab({
  db,
  users,
  currentUser,
  onUpdateConfig,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onSyncTeachers,
}: UserManagementTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [formEmail, setFormEmail] = useState('');
  const [formNama, setFormNama] = useState('');
  const [formNip, setFormNip] = useState('');
  const [formRole, setFormRole] = useState<RoleMode>('guru');
  const [formSubjectClassMap, setFormSubjectClassMap] = useState<Record<string, string[]>>({});
  const [formWaliClassId, setFormWaliClassId] = useState('');
  const [formIsKokuCoord, setFormIsKokuCoord] = useState(false);
  const [formIsEkstraCoord, setFormIsEkstraCoord] = useState(false);
  const [formActive, setFormActive] = useState(true);
  const [formSyncToCatalog, setFormSyncToCatalog] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);

  // Admin Utama (Waka Kurikulum) edit modal
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminNama, setAdminNama] = useState('');
  const [adminNip, setAdminNip] = useState('');
  const [savingAdmin, setSavingAdmin] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<UserAccount | null>(null);

  const subjectMap = useMemo(
    () => new Map(db.subjects.map((s) => [s.id, s])),
    [db.subjects],
  );
  const classMap = useMemo(
    () => new Map(db.classes.map((c) => [c.id, c])),
    [db.classes],
  );

  const serializedFormAssignments = useMemo(
    () => serializeSubjectClassMap(formSubjectClassMap, db.classes, db.subjects),
    [formSubjectClassMap, db.classes, db.subjects],
  );

  const mismatchCount = useMemo(() => countTeacherSyncMismatches(db), [db]);

  // Build quick-fill suggestions (with NIP) from existing Subjects and Classes
  const teacherPresets = useMemo<TeacherPreset[]>(() => {
    const map = new Map<string, TeacherPreset>();

    for (const sub of db.subjects) {
      const name = sub.guruPengampu.trim();
      const key = normalizeTeacherName(name);
      if (!key) continue;
      const nip = normalizeNipValue(sub.nipGuru);
      const entry = map.get(key) ?? {
        nama: name,
        nip: '',
        subjectIds: [],
        waliClassId: '',
        labels: [],
      };
      if (!entry.nip && nip) entry.nip = nip;
      if (!entry.subjectIds.includes(sub.id)) {
        entry.subjectIds.push(sub.id);
        entry.labels.push(sub.kode);
      }
      map.set(key, entry);
    }

    for (const cls of db.classes) {
      const name = cls.waliKelas.trim();
      const key = normalizeTeacherName(name);
      if (!key) continue;
      const nip = normalizeNipValue(cls.nipWaliKelas);
      const entry = map.get(key) ?? {
        nama: name,
        nip: '',
        subjectIds: [],
        waliClassId: '',
        labels: [],
      };
      if (!entry.nip && nip) entry.nip = nip;
      if (!entry.waliClassId) {
        entry.waliClassId = cls.id;
      }
      entry.labels.push(`Wali ${cls.nama}`);
      map.set(key, entry);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.nama.localeCompare(b.nama, 'id'),
    );
  }, [db.classes, db.subjects]);

  const unregisteredPresets = useMemo(() => {
    const registeredKeys = new Set<string>();
    const wakaKey = normalizeTeacherName(db.config.wakaKurikulum);
    if (wakaKey) registeredKeys.add(wakaKey);
    for (const u of users) {
      const key = normalizeTeacherName(u.nama);
      if (key) registeredKeys.add(key);
    }
    return teacherPresets.filter(
      (p) => !registeredKeys.has(normalizeTeacherName(p.nama)),
    );
  }, [db.config.wakaKurikulum, teacherPresets, users]);

  const buildPresetSubjectClassMap = (subjectIds: string[]): Record<string, string[]> => {
    const allClassIds = db.classes.map((c) => c.id);
    const next: Record<string, string[]> = {};
    for (const sid of subjectIds) {
      if (allClassIds.length > 0) {
        next[sid] = [...allClassIds];
      }
    }
    return next;
  };

  const openCreateModal = (preset?: TeacherPreset, defaultRole: RoleMode = 'guru') => {
    setEditingUser(null);
    setFormEmail('');
    setFormNama(preset?.nama ?? '');
    setFormNip(preset?.nip ?? '');
    setFormRole(defaultRole);
    setFormSubjectClassMap(
      defaultRole === 'guru' && preset ? buildPresetSubjectClassMap(preset.subjectIds) : {},
    );
    setFormWaliClassId(defaultRole === 'guru' ? preset?.waliClassId ?? '' : '');
    setFormIsKokuCoord(false);
    setFormIsEkstraCoord(false);
    setFormActive(true);
    setFormSyncToCatalog(defaultRole === 'guru');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (user: UserAccount) => {
    setEditingUser(user);
    setFormEmail(user.email ?? user.username);
    setFormNama(user.nama);
    setFormNip(inferUserNip(user, db));
    setFormRole(user.role);
    setFormSubjectClassMap(
      buildSubjectClassMap(
        user.teachingAssignments,
        user.subjectIds ?? [],
        db.classes,
        db.subjects,
      ),
    );
    setFormWaliClassId(user.waliClassId ?? '');
    setFormIsKokuCoord(user.isKokurikulerCoordinator === true);
    setFormIsEkstraCoord(user.isEkstrakurikulerCoordinator === true);
    setFormActive(user.active);
    setFormSyncToCatalog(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditAdminModal = () => {
    setAdminNama(db.config.wakaKurikulum ?? '');
    setAdminNip(db.config.nipWakaKurikulum ?? '');
    setAdminModalOpen(true);
  };

  const handleApplyPreset = (presetKey: string) => {
    if (!presetKey) return;
    const preset = teacherPresets.find(
      (p) => normalizeTeacherName(p.nama) === presetKey,
    );
    if (!preset) return;
    setFormNama(preset.nama);
    setFormNip(preset.nip);
    setFormRole('guru');
    setFormSubjectClassMap(buildPresetSubjectClassMap(preset.subjectIds));
    setFormWaliClassId(preset.waliClassId);
  };

  const toggleAllClassesForSubject = (subId: string) => {
    const allClassIds = db.classes.map((c) => c.id);
    setFormSubjectClassMap((prev) => {
      const current = prev[subId] ?? [];
      if (current.length > 0) {
        const next = { ...prev };
        delete next[subId];
        return next;
      }
      return { ...prev, [subId]: allClassIds };
    });
  };

  const toggleClassForSubject = (subId: string, classId: string) => {
    setFormSubjectClassMap((prev) => {
      const current = prev[subId] ?? [];
      const exists = current.includes(classId);
      const updated = exists
        ? current.filter((cid) => cid !== classId)
        : [...current, classId];
      if (updated.length === 0) {
        const next = { ...prev };
        delete next[subId];
        return next;
      }
      return { ...prev, [subId]: updated };
    });
  };

  const selectAllSubjectsAndClasses = () => {
    const allClassIds = db.classes.map((c) => c.id);
    const next: Record<string, string[]> = {};
    for (const s of db.subjects) {
      if (allClassIds.length > 0) {
        next[s.id] = [...allClassIds];
      }
    }
    setFormSubjectClassMap(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanEmail = formEmail.trim().toLowerCase();
    if (!editingUser && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Masukkan alamat email Google / Belajar.id yang valid.');
      return;
    }
    if (!formNama.trim()) {
      setFormError('Nama lengkap guru wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      const cleanNip = normalizeNipValue(formNip);
      const { teachingAssignments, subjectIds } = serializedFormAssignments;
      if (editingUser) {
        await onUpdateUser(editingUser.id, {
          nama: formNama.trim(),
          nip: cleanNip,
          role: formRole,
          subjectIds: formRole === 'guru' ? subjectIds : [],
          teachingAssignments: formRole === 'guru' ? teachingAssignments : [],
          waliClassId: formRole === 'guru' ? formWaliClassId : '',
          isKokurikulerCoordinator: formRole === 'guru' ? formIsKokuCoord : false,
          isEkstrakurikulerCoordinator: formRole === 'guru' ? formIsEkstraCoord : false,
          active: formActive,
          syncToCatalog: formSyncToCatalog,
        });
      } else {
        await onCreateUser({
          email: cleanEmail,
          nama: formNama.trim(),
          nip: cleanNip,
          role: formRole,
          subjectIds: formRole === 'guru' ? subjectIds : [],
          teachingAssignments: formRole === 'guru' ? teachingAssignments : [],
          waliClassId: formRole === 'guru' ? formWaliClassId : '',
          isKokurikulerCoordinator: formRole === 'guru' ? formIsKokuCoord : false,
          isEkstrakurikulerCoordinator: formRole === 'guru' ? formIsEkstraCoord : false,
          active: formActive,
          syncToCatalog: formSyncToCatalog,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan data guru.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminNama.trim()) return;
    setSavingAdmin(true);
    try {
      await onUpdateConfig({
        ...db.config,
        wakaKurikulum: adminNama.trim(),
        nipWakaKurikulum: normalizeNipValue(adminNip),
      });
      setAdminModalOpen(false);
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      await onSyncTeachers();
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Kelola <strong className="text-slate-700">Master Data Guru, NIP, dan Akun Login</strong> di satu tempat. Perubahan Nama atau NIP otomatis diselaraskan ke mata pelajaran, wali kelas, lembar penilaian, leger, dan cetak rapor.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={syncingAll}
            onClick={handleSyncAll}
            className={`min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              mismatchCount > 0
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            } disabled:opacity-60`}
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${syncingAll ? 'animate-spin' : ''}`}
            />
            <span>
              {syncingAll
                ? 'Menyinkronkan...'
                : mismatchCount > 0
                  ? `Sinkronkan Guru & NIP (${mismatchCount})`
                  : 'Sinkronkan Guru & NIP'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Guru &amp; Akun</span>
          </button>
        </div>
      </div>

      {mismatchCount > 0 ? (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-start sm:items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Terdeteksi <strong>{mismatchCount}</strong> data nama guru / NIP pada mata pelajaran, wali kelas, atau akun guru yang belum seragam. Klik <strong>Sinkronkan Guru &amp; NIP</strong> untuk menyamakan seluruhnya.
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-teal-50/50 border border-teal-200/80 rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs text-teal-900">
          <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
          <span>
            Nama guru dan NIP sudah terintegrasi dan selaras dengan Data Mapel, Data Kelas, Lembar Penilaian, dan Rapor PTS.
          </span>
        </div>
      )}

      {/* Mobile Account Cards (< md) */}
      <div className="md:hidden space-y-2.5">
        <div className="bg-teal-50/40 border border-teal-200 rounded-xl p-3.5 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="font-semibold text-sm text-slate-900 block truncate">
                {db.config.wakaKurikulum || 'Admin Utama Kurikulum'}
              </span>
              <span className="font-mono text-[11px] text-slate-600">
                {db.config.nipWakaKurikulum
                  ? `NIP ${db.config.nipWakaKurikulum}`
                  : 'NIP belum diisi'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800">
                <Shield className="w-3.5 h-3.5" />
                <span>Admin Utama</span>
              </span>
              <button
                type="button"
                onClick={openEditAdminModal}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-teal-800 rounded-lg hover:bg-teal-100"
                aria-label="Edit Nama & NIP Admin Utama"
              >
                <Pencil className="w-4 h-4" />
              </button>
            </div>
          </div>
          <p className="font-mono text-xs text-teal-900 break-all">
            {BOOTSTRAPPED_ADMIN_EMAIL}
          </p>
          <p className="text-xs text-slate-500">
            Waka Kurikulum · Akses seluruh mata pelajaran &amp; kelas
          </p>
        </div>

        {!users.some((u) => u.role === 'kepala_sekolah') && db.config.kepalaSekolah && (
          <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-900">
                Akun Kepala Sekolah belum terdaftar
              </p>
              <p className="text-[11px] text-amber-800 truncate mt-0.5">
                {db.config.kepalaSekolah}
                {db.config.nipKepalaSekolah ? ` · NIP ${db.config.nipKepalaSekolah}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                openCreateModal(
                  {
                    nama: db.config.kepalaSekolah,
                    nip: normalizeNipValue(db.config.nipKepalaSekolah),
                    subjectIds: [],
                    waliClassId: '',
                    labels: ['Kepala Sekolah'],
                  },
                  'kepala_sekolah',
                )
              }
              className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0"
            >
              Buat Akun Kepsek
            </button>
          </div>
        )}

        {users.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
            Belum ada akun guru tambahan. Ketuk &ldquo;Tambah Guru &amp; Akun&rdquo; untuk mendaftarkan email Belajar.id / Gmail beserta NIP rekan guru.
          </div>
        ) : (
          users.map((u) => {
            const isSelf =
              currentUser?.email?.toLowerCase() === (u.email ?? '').toLowerCase();
            const waliCls = u.waliClassId ? classMap.get(u.waliClassId) : null;
            const effectiveNip = inferUserNip(u, db);
            const hasSavedNip = Boolean(normalizeNipValue(u.nip));
            return (
              <div
                key={u.id}
                className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 truncate">
                      {u.nama}
                      {isSelf && (
                        <span className="ml-1.5 text-[11px] font-normal text-teal-700">
                          (Anda)
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[11px] text-slate-600 mt-0.5">
                      {effectiveNip ? (
                        <>
                          NIP {effectiveNip}
                          {!hasSavedNip && (
                            <span className="ml-1 text-amber-700 font-sans">
                              (dari mapel/kelas)
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-400 font-sans">
                          NIP belum diisi
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-xs text-slate-500 break-all mt-0.5">
                      {u.email || u.username}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(u)}
                      className="min-w-[44px] min-h-[40px] flex items-center justify-center text-slate-600 rounded-lg hover:bg-slate-100"
                      aria-label={`Edit ${u.nama}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isSelf}
                      onClick={() => setDeleteTarget(u)}
                      className="min-w-[44px] min-h-[40px] flex items-center justify-center text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-30"
                      aria-label={`Hapus ${u.nama}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    {u.role === 'kurikulum'
                      ? 'Urusan Kurikulum'
                      : u.role === 'kepala_sekolah'
                        ? 'Kepala Sekolah'
                        : 'Guru Mapel'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {u.role === 'kurikulum' || u.role === 'kepala_sekolah'
                      ? 'Semua Kelas (Supervisi)'
                      : waliCls
                        ? `Wali ${waliCls.nama}`
                        : 'Bukan Wali'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={u.active ? 'text-teal-700 font-medium' : 'text-slate-400'}>
                    {u.active ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>

                {u.role === 'guru' && u.subjectIds.length > 0 && (() => {
                  const perSubMap = buildSubjectClassMap(
                    u.teachingAssignments,
                    u.subjectIds,
                    db.classes,
                    db.subjects,
                  );
                  const isExplicit = hasExplicitTeachingAssignments(u);
                  return (
                    <div className="flex flex-wrap gap-1">
                      {u.subjectIds.map((sid) => {
                        const sub = subjectMap.get(sid);
                        if (!sub) return null;
                        const cids = perSubMap[sid] ?? [];
                        const classLabels = cids
                          .map((cid) => classMap.get(cid)?.nama)
                          .filter(Boolean);
                        const isAllClasses =
                          !isExplicit ||
                          (db.classes.length > 0 && classLabels.length >= db.classes.length);
                        return (
                          <span
                            key={sid}
                            className="px-1.5 py-0.5 text-[11px] font-mono bg-slate-100 border border-slate-200 text-slate-700 rounded"
                          >
                            {sub.kode}
                            {isAllClasses
                              ? ' (Semua)'
                              : classLabels.length > 0
                                ? `: ${classLabels.join(', ')}`
                                : ''}
                          </span>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Email Google / Belajar.id</th>
                <th className="py-3 px-4">Nama Guru &amp; NIP</th>
                <th className="py-3 px-4">Peran</th>
                <th className="py-3 px-4">Mata Pelajaran Diampu</th>
                <th className="py-3 px-4">Wali Kelas</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              <tr className="bg-teal-50/40">
                <td className="py-3 px-4 font-mono text-xs font-semibold text-teal-900 whitespace-nowrap">
                  {BOOTSTRAPPED_ADMIN_EMAIL}
                </td>
                <td className="py-3 px-4">
                  <div className="font-medium text-slate-900">
                    {db.config.wakaKurikulum || 'Admin Utama Kurikulum'}
                    {currentUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && (
                      <span className="ml-2 text-[11px] font-normal text-teal-700">
                        (Sedang login)
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5">
                    {db.config.nipWakaKurikulum
                      ? `NIP ${db.config.nipWakaKurikulum}`
                      : 'NIP belum diisi'}
                  </div>
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800">
                    <Shield className="w-3.5 h-3.5" />
                    <span>Admin Utama</span>
                  </span>
                </td>
                <td className="py-3 px-4 text-xs text-slate-500">
                  Akses seluruh mata pelajaran
                </td>
                <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                  Semua Kelas
                </td>
                <td className="py-3 px-4 text-center whitespace-nowrap">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Aktif</span>
                  </span>
                </td>
                <td className="py-3 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={openEditAdminModal}
                    className="p-1.5 text-teal-700 hover:text-teal-900 rounded-md hover:bg-teal-100/70"
                    title="Edit Nama & NIP Waka Kurikulum"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </td>
              </tr>

              {!users.some((u) => u.role === 'kepala_sekolah') && db.config.kepalaSekolah && (
                <tr className="bg-amber-50/40">
                  <td className="py-3 px-4 text-xs text-amber-800 font-medium whitespace-nowrap">
                    Belum ada email login
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{db.config.kepalaSekolah}</div>
                    <div className="text-xs font-mono text-slate-500 mt-0.5">
                      {db.config.nipKepalaSekolah
                        ? `NIP ${db.config.nipKepalaSekolah}`
                        : 'NIP belum diisi'}
                    </div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="text-xs font-semibold text-amber-800">
                      Kepala Sekolah
                    </span>
                  </td>
                  <td colSpan={3} className="py-3 px-4 text-xs text-amber-900">
                    Daftarkan akun email Google/Belajar.id agar Kepala Sekolah dapat memeriksa jurnal &amp; penilaian serta memberi persetujuan/revisi.
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        openCreateModal(
                          {
                            nama: db.config.kepalaSekolah,
                            nip: normalizeNipValue(db.config.nipKepalaSekolah),
                            subjectIds: [],
                            waliClassId: '',
                            labels: ['Kepala Sekolah'],
                          },
                          'kepala_sekolah',
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Buat Akun
                    </button>
                  </td>
                </tr>
              )}

              {users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 text-xs">
                    Belum ada akun guru tambahan. Klik &ldquo;Tambah Guru &amp; Akun&rdquo; untuk mendaftarkan email Belajar.id / Gmail beserta NIP rekan guru.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf =
                    currentUser?.email?.toLowerCase() === (u.email ?? '').toLowerCase();
                  const waliCls = u.waliClassId ? classMap.get(u.waliClassId) : null;
                  const effectiveNip = inferUserNip(u, db);
                  const hasSavedNip = Boolean(normalizeNipValue(u.nip));
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {u.email || u.username}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {u.nama}
                          {isSelf && (
                            <span className="ml-2 text-[11px] font-normal text-teal-700">
                              (Sedang login)
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-500 mt-0.5">
                          {effectiveNip ? (
                            <>
                              NIP {effectiveNip}
                              {!hasSavedNip && (
                                <span className="ml-1.5 text-[11px] font-sans text-amber-700">
                                  (dari mapel/kelas)
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="font-sans text-slate-400">
                              NIP belum diisi
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {u.role === 'kurikulum' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800">
                            <Shield className="w-3.5 h-3.5" />
                            <span>Urusan Kurikulum</span>
                          </span>
                        ) : u.role === 'kepala_sekolah' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                            <Shield className="w-3.5 h-3.5" />
                            <span>Kepala Sekolah</span>
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <span className="text-xs font-medium text-slate-700 block">
                              Guru Mapel
                            </span>
                            {(u.isKokurikulerCoordinator || u.isEkstrakurikulerCoordinator) && (
                              <div className="flex flex-wrap gap-1">
                                {u.isKokurikulerCoordinator && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                    Koord. Kokurikuler
                                  </span>
                                )}
                                {u.isEkstrakurikulerCoordinator && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                    Koord. Ekstra
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {u.role === 'kurikulum' ? (
                          <span className="text-xs text-slate-500">
                            Akses seluruh mata pelajaran
                          </span>
                        ) : u.role === 'kepala_sekolah' ? (
                          <span className="text-xs text-amber-800">
                            Supervisi jurnal, nilai &amp; persetujuan/revisi
                          </span>
                        ) : u.subjectIds.length === 0 ? (
                          <span className="text-xs text-slate-400">
                            Belum ditugaskan
                          </span>
                        ) : (() => {
                          const perSubMap = buildSubjectClassMap(
                            u.teachingAssignments,
                            u.subjectIds,
                            db.classes,
                            db.subjects,
                          );
                          const isExplicit = hasExplicitTeachingAssignments(u);
                          return (
                            <div className="flex flex-wrap gap-1.5">
                              {u.subjectIds.map((sid) => {
                                const sub = subjectMap.get(sid);
                                if (!sub) return null;
                                const cids = perSubMap[sid] ?? [];
                                const classLabels = cids
                                  .map((cid) => classMap.get(cid)?.nama)
                                  .filter(Boolean);
                                const isAllClasses =
                                  !isExplicit ||
                                  (db.classes.length > 0 && classLabels.length >= db.classes.length);
                                return (
                                  <span
                                    key={sid}
                                    title={`${sub.nama}${isAllClasses ? ' (Semua Kelas)' : `: Kelas ${classLabels.join(', ')}`}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono bg-slate-100 border border-slate-200 text-slate-700 rounded"
                                  >
                                    <span className="font-semibold text-slate-900">
                                      {sub.kode}
                                    </span>
                                    <span className="text-slate-500">
                                      {isAllClasses
                                        ? '(Semua)'
                                        : classLabels.length > 0
                                          ? `(${classLabels.join(', ')})`
                                          : ''}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {u.role === 'kurikulum' || u.role === 'kepala_sekolah'
                          ? 'Semua Kelas'
                          : waliCls
                            ? `Kelas ${waliCls.nama}`
                            : '—'}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {u.active ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Aktif</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
                            <UserX className="w-3.5 h-3.5" />
                            <span>Nonaktif</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                          title="Edit data guru, NIP, atau penugasan"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => setDeleteTarget(u)}
                          className="p-1.5 text-slate-500 hover:text-red-600 rounded-md hover:bg-red-50 ml-1 disabled:opacity-30 disabled:pointer-events-none"
                          title={
                            isSelf
                              ? 'Tidak dapat menghapus akun yang sedang login'
                              : 'Hapus akses email ini'
                          }
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Unregistered Teachers Found in Subjects / Classes */}
      {unregisteredPresets.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">
                Guru Mapel / Wali Kelas yang Belum Terdaftar di Master Akun ({unregisteredPresets.length})
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Klik &ldquo;Daftarkan Akun&rdquo; untuk langsung menghubungkan nama, NIP, mapel, dan kelas perwaliannya ke akun login guru.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {unregisteredPresets.map((preset) => (
              <div
                key={preset.nama}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {preset.nama}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono">
                      {preset.nip ? `NIP ${preset.nip}` : 'NIP belum diisi'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{preset.labels.join(', ')}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateModal(preset)}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Daftarkan Akun</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Create / Edit Teacher & Account */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingUser
            ? `Edit Data Guru: ${editingUser.email || editingUser.username}`
            : 'Tambah Data Guru & Akun Login'
        }
        subtitle="Nama dan NIP guru di sini akan diselaraskan ke mata pelajaran, wali kelas, lembar penilaian, dan rapor."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {formError}
            </div>
          )}

          {!editingUser && teacherPresets.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Isi Cepat dari Data Guru &amp; Wali Kelas yang Sudah Ada (Opsional)
              </label>
              <select
                value={
                  teacherPresets.some(
                    (p) => normalizeTeacherName(p.nama) === normalizeTeacherName(formNama),
                  )
                    ? normalizeTeacherName(formNama)
                    : ''
                }
                onChange={(e) => handleApplyPreset(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">— Pilih nama guru untuk mengisi NIP, mapel &amp; wali kelas otomatis —</option>
                {teacherPresets.map((p) => (
                  <option
                    key={normalizeTeacherName(p.nama)}
                    value={normalizeTeacherName(p.nama)}
                  >
                    {p.nama}
                    {p.nip ? ` · NIP ${p.nip}` : ''} ({p.labels.join(', ')})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Google / Belajar.id
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  disabled={Boolean(editingUser)}
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="guru@guru.smp.belajar.id"
                  className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Peran Akun
              </label>
              <select
                value={formRole}
                onChange={(e) => {
                  const nextRole = e.target.value as RoleMode;
                  setFormRole(nextRole);
                  if (nextRole === 'kepala_sekolah') {
                    setFormSyncToCatalog(false);
                    if (!editingUser && !formNama.trim() && db.config.kepalaSekolah) {
                      setFormNama(db.config.kepalaSekolah);
                      setFormNip(normalizeNipValue(db.config.nipKepalaSekolah));
                    }
                  }
                }}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="guru">Guru Mapel / Wali Kelas</option>
                <option value="kepala_sekolah">Kepala Sekolah (Supervisi &amp; Persetujuan)</option>
                <option value="kurikulum">Urusan Kurikulum (Admin)</option>
              </select>
              {formRole === 'kepala_sekolah' && (
                <p className="text-[11px] text-amber-800 mt-1">
                  Dapat memantau seluruh jurnal, nilai, leger, jadwal &amp; rapor serta memberi status Disetujui atau Revisi. Tidak mengubah nilai/data master.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Lengkap &amp; Gelar
              </label>
              <input
                type="text"
                required
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                placeholder="Budi Santoso, S.Pd."
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                NIP (Nomor Induk Pegawai)
              </label>
              <input
                type="text"
                value={formNip}
                onChange={(e) => setFormNip(e.target.value)}
                placeholder="198208172009021005"
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          {formRole === 'guru' && (
            <>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Mata Pelajaran per Kelas yang Diampu
                    </label>
                    <p className="text-[11px] text-slate-500">
                      {serializedFormAssignments.subjectIds.length} mapel ·{' '}
                      {serializedFormAssignments.teachingAssignments.length} kelas-mapel dipilih
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={selectAllSubjectsAndClasses}
                      className="text-teal-700 font-medium hover:underline"
                    >
                      Pilih Semua Mapel &amp; Kelas
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setFormSubjectClassMap({})}
                      className="text-slate-500 hover:underline"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg p-2.5 space-y-2 bg-slate-50/60">
                  {db.subjects.length === 0 || db.classes.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      Tambahkan minimal satu mata pelajaran dan kelas di Master Data terlebih dahulu.
                    </p>
                  ) : (
                    db.subjects.map((sub) => {
                      const selectedClassIds = formSubjectClassMap[sub.id] ?? [];
                      const isActiveSubject = selectedClassIds.length > 0;
                      const isAllClasses =
                        db.classes.length > 0 &&
                        selectedClassIds.length >= db.classes.length;
                      return (
                        <div
                          key={sub.id}
                          className={`rounded-lg border p-2.5 transition-colors ${
                            isActiveSubject
                              ? 'bg-teal-50/60 border-teal-300'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 cursor-pointer min-w-0">
                              <input
                                type="checkbox"
                                checked={isActiveSubject}
                                onChange={() => toggleAllClassesForSubject(sub.id)}
                                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
                              />
                              <span className="text-xs font-semibold text-slate-900 truncate">
                                {sub.kode} · {sub.nama}
                              </span>
                            </label>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                {selectedClassIds.length}/{db.classes.length} kls
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleAllClassesForSubject(sub.id)}
                                className="text-[11px] font-medium text-teal-700 hover:underline whitespace-nowrap"
                              >
                                {isAllClasses ? 'Hapus Semua' : 'Semua Kelas'}
                              </button>
                            </div>
                          </div>

                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {db.classes.map((cls) => {
                              const classChecked = selectedClassIds.includes(cls.id);
                              return (
                                <button
                                  key={cls.id}
                                  type="button"
                                  onClick={() => toggleClassForSubject(sub.id, cls.id)}
                                  className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                                    classChecked
                                      ? 'bg-teal-700 text-white border-teal-700 shadow-2xs'
                                      : 'bg-white text-slate-600 border-slate-300 hover:border-teal-400 hover:text-slate-900'
                                  }`}
                                >
                                  {cls.nama}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Penugasan Wali Kelas (Opsional)
                </label>
                <select
                  value={formWaliClassId}
                  onChange={(e) => setFormWaliClassId(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="">Bukan Wali Kelas</option>
                  {db.classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      Wali Kelas {cls.nama} ({cls.waliKelas}
                      {cls.nipWaliKelas ? ` · NIP ${cls.nipWaliKelas}` : ''})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Wali kelas dapat mengisi absensi &amp; catatan wali pada kelas perwaliannya.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-xs font-semibold text-slate-800">
                  Tugas Tambahan Koordinator Kegiatan (Opsional)
                </p>
                <p className="text-[11px] text-slate-500">
                  Menu <strong>Kokurikuler &amp; Ekstra</strong> (absen murid &amp; jurnal kegiatan) hanya muncul pada guru yang dicentang di bawah ini.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                  <label className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 cursor-pointer hover:border-emerald-300">
                    <input
                      type="checkbox"
                      checked={formIsKokuCoord}
                      onChange={(e) => setFormIsKokuCoord(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span className="font-medium">Koordinator Kokurikuler</span>
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 cursor-pointer hover:border-indigo-300">
                    <input
                      type="checkbox"
                      checked={formIsEkstraCoord}
                      onChange={(e) => setFormIsEkstraCoord(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                    />
                    <span className="font-medium">Koordinator Ekstrakurikuler</span>
                  </label>
                </div>
              </div>
            </>
          )}

          <div className="space-y-2 pt-1">
            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formSyncToCatalog}
                onChange={(e) => setFormSyncToCatalog(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>
                Sinkronkan otomatis Nama &amp; NIP ini ke Mata Pelajaran dan Wali Kelas yang ditugaskan (lembar nilai &amp; cetak rapor)
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formActive}
                onChange={(e) => setFormActive(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Akun aktif dan diizinkan masuk ke SiKurma</span>
            </label>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Data Guru'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Admin Utama (Waka Kurikulum) Nama & NIP */}
      <Modal
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        title="Edit Data Admin Utama (Waka Kurikulum)"
        subtitle="Nama dan NIP ini digunakan pada tanda tangan Leger serta otomatis disinkronkan jika mengampu mapel atau wali kelas."
      >
        <form onSubmit={handleSubmitAdmin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email Admin Utama
            </label>
            <input
              type="text"
              disabled
              value={BOOTSTRAPPED_ADMIN_EMAIL}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-100 text-slate-500 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lengkap Waka Kurikulum
            </label>
            <input
              type="text"
              required
              value={adminNama}
              onChange={(e) => setAdminNama(e.target.value)}
              placeholder="Raffri Setiawan, S.Pd., M.Pd."
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              NIP Waka Kurikulum
            </label>
            <input
              type="text"
              value={adminNip}
              onChange={(e) => setAdminNip(e.target.value)}
              placeholder="198904122019031004"
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setAdminModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingAdmin}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {savingAdmin ? 'Menyimpan...' : 'Simpan & Sinkronkan'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Akses Email Guru?"
        message={`Email "${deleteTarget?.email ?? deleteTarget?.username ?? ''}" (${deleteTarget?.nama ?? ''}) tidak akan bisa lagi masuk ke SiKurma.`}
        confirmLabel="Ya, Hapus Akses"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await onDeleteUser(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
