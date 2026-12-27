import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Check,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type {
  ActivityProgram,
  ActivityType,
  DatabaseState,
} from '../types/curriculum.ts';
import { sortClasses } from '../utils/classOrder.ts';
import { sortStudentsByAbsen } from '../utils/studentOrder.ts';
import {
  buildMasterTeacherOptions,
  normalizeTeacherName,
} from '../utils/teacherDirectory.ts';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

interface ActivityMasterTabProps {
  db: DatabaseState;
  onSaveProgram: (payload: {
    id?: string;
    type: ActivityType;
    nama: string;
    jadwal: string;
    deskripsi: string;
    materiList: string[];
    teacherNames: string[];
    teacherEmails: string[];
    studentIds: string[];
    tahunAjaran: string;
    semester: 'Ganjil' | 'Genap';
    active: boolean;
  }) => Promise<void>;
  onDeleteProgram: (programId: string) => Promise<void>;
  onUpdateUser?: (
    id: string,
    payload: {
      isKokurikulerCoordinator?: boolean;
      isEkstrakurikulerCoordinator?: boolean;
    },
  ) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ActivityMasterTab({
  db,
  onSaveProgram,
  onDeleteProgram,
  onUpdateUser,
  onNotify,
}: ActivityMasterTabProps) {
  const [filterType, setFilterType] = useState<'ALL' | ActivityType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ActivityProgram | null>(null);
  const [formType, setFormType] = useState<ActivityType>('kokurikuler');
  const [formNama, setFormNama] = useState('');
  const [formJadwal, setFormJadwal] = useState('');
  const [formDeskripsi, setFormDeskripsi] = useState('');
  const [formMateriList, setFormMateriList] = useState<string[]>([]);
  const [newMateriText, setNewMateriText] = useState('');
  const [formTeacherKeys, setFormTeacherKeys] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState('');
  const [formStudentIds, setFormStudentIds] = useState<string[]>([]);
  const [studentClassFilter, setStudentClassFilter] = useState<string>('ALL');
  const [studentSearch, setStudentSearch] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ActivityProgram | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [coordModalOpen, setCoordModalOpen] = useState(false);
  const [updatingCoordId, setUpdatingCoordId] = useState<string | null>(null);

  const activeGuruAccounts = useMemo(
    () =>
      (db.users ?? [])
        .filter((u) => u.active && u.role === 'guru')
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [db.users],
  );
  const kokuCoordinators = useMemo(
    () => activeGuruAccounts.filter((u) => u.isKokurikulerCoordinator === true),
    [activeGuruAccounts],
  );
  const ekstraCoordinators = useMemo(
    () => activeGuruAccounts.filter((u) => u.isEkstrakurikulerCoordinator === true),
    [activeGuruAccounts],
  );

  const handleToggleCoordinator = async (
    userId: string,
    field: 'isKokurikulerCoordinator' | 'isEkstrakurikulerCoordinator',
    nextVal: boolean,
  ) => {
    if (!onUpdateUser) return;
    setUpdatingCoordId(`${userId}:${field}`);
    try {
      await onUpdateUser(userId, { [field]: nextVal });
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Gagal memperbarui tugas koordinator.',
      );
    } finally {
      setUpdatingCoordId(null);
    }
  };

  const orderedClasses = useMemo(() => sortClasses(db.classes), [db.classes]);
  const classMap = useMemo(
    () => new Map(orderedClasses.map((c) => [c.id, c])),
    [orderedClasses],
  );
  const classRankMap = useMemo(
    () => new Map(orderedClasses.map((c, idx) => [c.id, idx])),
    [orderedClasses],
  );

  const orderedStudents = useMemo(() => {
    const grouped = new Map<string, typeof db.students>();
    for (const s of db.students) {
      const list = grouped.get(s.classId) ?? [];
      list.push(s);
      grouped.set(s.classId, list);
    }
    const result: typeof db.students = [];
    for (const cls of orderedClasses) {
      result.push(...sortStudentsByAbsen(grouped.get(cls.id) ?? []));
    }
    // Include any orphan students cleanly
    for (const [cid, list] of grouped.entries()) {
      if (!classMap.has(cid)) {
        result.push(...sortStudentsByAbsen(list));
      }
    }
    return result;
  }, [db.students, orderedClasses, classMap]);

  const teacherOptions = useMemo(() => {
    const map = new Map<string, { key: string; nama: string; email: string }>();
    for (const opt of buildMasterTeacherOptions(db)) {
      const key = normalizeTeacherName(opt.nama);
      if (!key) continue;
      map.set(key, { key, nama: opt.nama, email: '' });
    }
    for (const u of db.users ?? []) {
      if (!u.active) continue;
      const key = normalizeTeacherName(u.nama);
      if (!key) continue;
      const existing = map.get(key);
      map.set(key, {
        key,
        nama: existing?.nama ?? u.nama,
        email: (u.email ?? '').trim().toLowerCase(),
      });
    }
    return Array.from(map.values()).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [db]);

  const programs = db.activityPrograms ?? [];
  const filteredPrograms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return programs.filter((p) => {
      if (filterType !== 'ALL' && p.type !== filterType) return false;
      if (!q) return true;
      return (
        p.nama.toLowerCase().includes(q) ||
        p.jadwal.toLowerCase().includes(q) ||
        p.teacherNames.some((t) => t.toLowerCase().includes(q)) ||
        p.materiList.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [programs, filterType, searchQuery]);

  const kokuCount = programs.filter((p) => p.type === 'kokurikuler').length;
  const ekstraCount = programs.filter((p) => p.type === 'ekstrakurikuler').length;

  const openCreateModal = (defaultType: ActivityType) => {
    setEditing(null);
    setFormType(defaultType);
    setFormNama('');
    setFormJadwal(
      defaultType === 'kokurikuler' ? 'Jumat, 08.00–10.00' : 'Sabtu, 09.00–11.00',
    );
    setFormDeskripsi('');
    setFormMateriList([]);
    setNewMateriText('');
    setFormTeacherKeys([]);
    setTeacherSearch('');
    setFormStudentIds([]);
    setStudentClassFilter('ALL');
    setStudentSearch('');
    setFormActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (p: ActivityProgram) => {
    setEditing(p);
    setFormType(p.type);
    setFormNama(p.nama);
    setFormJadwal(p.jadwal);
    setFormDeskripsi(p.deskripsi);
    setFormMateriList([...p.materiList]);
    setNewMateriText('');
    const matchedKeys = p.teacherNames
      .map((n) => normalizeTeacherName(n))
      .filter(Boolean);
    setFormTeacherKeys(Array.from(new Set(matchedKeys)));
    setTeacherSearch('');
    setFormStudentIds([...p.studentIds]);
    setStudentClassFilter('ALL');
    setStudentSearch('');
    setFormActive(p.active);
    setFormError(null);
    setModalOpen(true);
  };

  const handleAddMateri = () => {
    const clean = newMateriText.trim();
    if (!clean) return;
    if (formMateriList.some((m) => m.toLowerCase() === clean.toLowerCase())) {
      setNewMateriText('');
      return;
    }
    setFormMateriList((prev) => [...prev, clean.slice(0, 160)]);
    setNewMateriText('');
  };

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teacherOptions;
    return teacherOptions.filter(
      (t) =>
        t.nama.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q),
    );
  }, [teacherOptions, teacherSearch]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return orderedStudents.filter((s) => {
      if (studentClassFilter !== 'ALL' && s.classId !== studentClassFilter) {
        return false;
      }
      if (!q) return true;
      const clsName = classMap.get(s.classId)?.nama ?? '';
      return (
        s.nama.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        clsName.toLowerCase().includes(q)
      );
    });
  }, [orderedStudents, studentClassFilter, studentSearch, classMap]);

  const toggleTeacherKey = (key: string) => {
    setFormTeacherKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const toggleStudentId = (id: string) => {
    setFormStudentIds((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );
  };

  const selectAllVisibleStudents = () => {
    setFormStudentIds((prev) => {
      const set = new Set(prev);
      for (const s of filteredStudents) set.add(s.id);
      return Array.from(set);
    });
  };

  const clearVisibleStudents = () => {
    const visibleSet = new Set(filteredStudents.map((s) => s.id));
    setFormStudentIds((prev) => prev.filter((id) => !visibleSet.has(id)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formNama.trim()) {
      setFormError('Nama kegiatan wajib diisi.');
      return;
    }

    const chosenTeachers = formTeacherKeys
      .map((k) => teacherOptions.find((t) => t.key === k))
      .filter((t): t is { key: string; nama: string; email: string } => Boolean(t));

    // Also preserve any teacher names from editing that didn't match an option
    const teacherNames = chosenTeachers.map((t) => t.nama);
    const teacherEmails = chosenTeachers.map((t) => t.email).filter(Boolean);

    const pendingMateri = newMateriText.trim();
    const finalMateriList =
      pendingMateri &&
      !formMateriList.some((m) => m.toLowerCase() === pendingMateri.toLowerCase())
        ? [...formMateriList, pendingMateri.slice(0, 160)]
        : formMateriList;

    setSaving(true);
    try {
      await onSaveProgram({
        ...(editing ? { id: editing.id } : {}),
        type: formType,
        nama: formNama.trim(),
        jadwal: formJadwal.trim(),
        deskripsi: formDeskripsi.trim(),
        materiList: finalMateriList,
        teacherNames,
        teacherEmails,
        studentIds: formStudentIds,
        tahunAjaran: editing?.tahunAjaran || db.config.tahunAjaran,
        semester: editing?.semester || db.config.semester,
        active: formActive,
      });
      setModalOpen(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menyimpan kegiatan.';
      setFormError(msg);
      onNotify?.('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteProgram(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Gagal menghapus kegiatan.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const selectedStudentCountByClass = useMemo(() => {
    const selectedSet = new Set(formStudentIds);
    const counts = new Map<string, number>();
    for (const s of orderedStudents) {
      if (selectedSet.has(s.id)) {
        counts.set(s.classId, (counts.get(s.classId) ?? 0) + 1);
      }
    }
    return counts;
  }, [formStudentIds, orderedStudents]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">
            Master Data Kokurikuler &amp; Ekstrakurikuler
          </h2>
          <p className="text-xs text-slate-500">
            Atur daftar kegiatan, pilihan materi jurnal, guru pengampu/pembina, siswa peserta, dan akun koordinator pemegang menu.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onUpdateUser && (
            <button
              type="button"
              onClick={() => setCoordModalOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
            >
              <UserCog className="w-3.5 h-3.5" />
              <span>Atur Koordinator Guru</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateModal('kokurikuler')}
            className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Kokurikuler</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('ekstrakurikuler')}
            className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Ekstrakurikuler</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Koordinator Pemegang Menu */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <div className="min-w-0 space-y-1 text-xs">
            <p className="font-semibold text-slate-800">
              Akses Menu Kokurikuler &amp; Ekstra di Akun Guru
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
              <span>
                <strong className="text-emerald-700">Koord. Kokurikuler:</strong>{' '}
                {kokuCoordinators.length > 0
                  ? kokuCoordinators.map((u) => u.nama).join(', ')
                  : 'Belum ada guru dipilih'}
              </span>
              <span>
                <strong className="text-indigo-700">Koord. Ekstra:</strong>{' '}
                {ekstraCoordinators.length > 0
                  ? ekstraCoordinators.map((u) => u.nama).join(', ')
                  : 'Belum ada guru dipilih'}
              </span>
            </div>
          </div>
        </div>
        {onUpdateUser && (
          <button
            type="button"
            onClick={() => setCoordModalOpen(true)}
            className="shrink-0 self-start md:self-center px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
          >
            Kelola Akses Guru
          </button>
        )}
      </div>

      {/* Filter bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl self-start">
          {(
            [
              ['ALL', `Semua (${programs.length})`],
              ['kokurikuler', `Kokurikuler (${kokuCount})`],
              ['ekstrakurikuler', `Ekstrakurikuler (${ekstraCount})`],
            ] as Array<['ALL' | ActivityType, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterType(id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                filterType === id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kegiatan, guru, atau materi..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>
      </div>

      {/* Program list */}
      {filteredPrograms.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-2">
          <Sparkles className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Belum ada kegiatan {filterType === 'kokurikuler' ? 'kokurikuler' : filterType === 'ekstrakurikuler' ? 'ekstrakurikuler' : 'kokurikuler atau ekstrakurikuler'}
          </p>
          <p className="text-xs text-slate-500">
            Tambahkan kegiatan terlebih dahulu agar koordinator dapat mengisi absensi murid dan jurnal kegiatan.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPrograms.map((p) => {
            const isKoku = p.type === 'kokurikuler';
            const participantClasses = Array.from(
              new Set(
                p.studentIds
                  .map((sid) => db.students.find((s) => s.id === sid)?.classId)
                  .filter((cid): cid is string => Boolean(cid)),
              ),
            )
              .sort(
                (a, b) =>
                  (classRankMap.get(a) ?? 999) - (classRankMap.get(b) ?? 999),
              )
              .map((cid) => classMap.get(cid)?.nama ?? cid);

            return (
              <div
                key={p.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-md ${
                          isKoku
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                        }`}
                      >
                        {isKoku ? 'Kokurikuler' : 'Ekstrakurikuler'}
                      </span>
                      {!p.active && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-500">
                          Nonaktif
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1.5 truncate">
                      {p.nama}
                    </h3>
                    {p.jadwal && (
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                        <span>{p.jadwal}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                      title="Edit kegiatan"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                      title="Hapus kegiatan"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {p.deskripsi && (
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                    {p.deskripsi}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Users className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span className="tabular-nums font-semibold">
                      {p.studentIds.length} Siswa
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <BookOpen className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    <span className="tabular-nums font-semibold">
                      {p.materiList.length} Materi
                    </span>
                  </div>
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <div>
                    <span className="font-semibold text-slate-700">Pengampu:</span>{' '}
                    {p.teacherNames.length > 0
                      ? p.teacherNames.join(', ')
                      : 'Belum dipilih'}
                  </div>
                  {participantClasses.length > 0 && (
                    <div className="text-[11px] text-slate-500">
                      Kelas peserta: {participantClasses.join(', ')}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah/Edit Kegiatan */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Edit Kegiatan ${formType === 'kokurikuler' ? 'Kokurikuler' : 'Ekstrakurikuler'}`
            : `Tambah Kegiatan ${formType === 'kokurikuler' ? 'Kokurikuler' : 'Ekstrakurikuler'}`
        }
        subtitle="Lengkapi nama kegiatan, daftar materi jurnal, guru pengampu, dan siswa yang mengikuti."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jenis Kegiatan
              </label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as ActivityType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="kokurikuler">Kokurikuler</option>
                <option value="ekstrakurikuler">Ekstrakurikuler</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Kegiatan
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                placeholder={
                  formType === 'kokurikuler'
                    ? 'Contoh: Projek P5 Gaya Hidup Berkelanjutan'
                    : 'Contoh: Pramuka, Futsal, PMR, Paskibra'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jadwal / Waktu (Opsional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={formJadwal}
                onChange={(e) => setFormJadwal(e.target.value)}
                placeholder="Contoh: Jumat, 08.00–10.00"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Keterangan Singkat (Opsional)
              </label>
              <input
                type="text"
                maxLength={600}
                value={formDeskripsi}
                onChange={(e) => setFormDeskripsi(e.target.value)}
                placeholder="Tujuan / ruang lingkup kegiatan"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          {/* Daftar Materi */}
          <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                Daftar Materi Kegiatan ({formMateriList.length})
              </label>
              <span className="text-[11px] text-slate-500">
                Dipilih saat mengisi jurnal kegiatan
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={160}
                value={newMateriText}
                onChange={(e) => setNewMateriText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddMateri();
                  }
                }}
                placeholder="Ketik materi lalu tekan Tambah (mis. Pengenalan Topik, Praktik Lapangan...)"
                className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="button"
                onClick={handleAddMateri}
                className="px-3 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 shrink-0"
              >
                Tambah
              </button>
            </div>
            {formMateriList.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {formMateriList.map((m, idx) => (
                  <span
                    key={`${m}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-white border border-slate-200 text-slate-800 rounded-lg"
                  >
                    <span>{m}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormMateriList((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-rose-600"
                      aria-label={`Hapus materi ${m}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Guru Pengampu / Pembina */}
          <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                Guru Pengampu / Pembina ({formTeacherKeys.length} dipilih)
              </label>
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="Cari nama guru..."
                className="w-full sm:w-52 px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
              {filteredTeachers.map((t) => {
                const checked = formTeacherKeys.includes(t.key);
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => toggleTeacherKey(t.key)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 text-left text-xs rounded-lg border transition-colors ${
                      checked
                        ? 'bg-teal-50 border-teal-400 text-teal-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="truncate">{t.nama}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Siswa Peserta */}
          <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                Siswa Peserta ({formStudentIds.length} dipilih)
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={studentClassFilter}
                  onChange={(e) => setStudentClassFilter(e.target.value)}
                  className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="ALL">Semua Kelas</option>
                  {orderedClasses.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      Kelas {cls.nama} ({selectedStudentCountByClass.get(cls.id) ?? 0} dipilih)
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Cari siswa..."
                  className="w-36 px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <button
                  type="button"
                  onClick={selectAllVisibleStudents}
                  className="px-2 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={clearVisibleStudents}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                >
                  Bersihkan
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pr-1">
              {filteredStudents.map((s) => {
                const checked = formStudentIds.includes(s.id);
                const clsName = classMap.get(s.classId)?.nama ?? '-';
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleStudentId(s.id)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 text-left text-xs rounded-lg border transition-colors ${
                      checked
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate">{s.nama}</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        Kelas {clsName}{s.nis ? ` · ${s.nis}` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={formActive}
              onChange={(e) => setFormActive(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Kegiatan aktif dan tampil di menu koordinator</span>
          </label>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Kegiatan'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Kegiatan?"
        message={`Kegiatan "${deleteTarget?.nama ?? ''}" akan dihapus dari Master Data.`}
        confirmLabel={deleting ? 'Menghapus...' : 'Hapus'}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        danger
      />

      {/* Modal Atur Koordinator Pemegang Menu */}
      <Modal
        open={coordModalOpen}
        onClose={() => setCoordModalOpen(false)}
        title="Atur Koordinator Kokurikuler & Ekstrakurikuler"
        subtitle="Menu Kokurikuler & Ekstra hanya muncul pada akun guru yang diberi tugas koordinator di bawah ini (berlaku real-time)."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3">
          {activeGuruAccounts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Belum ada akun guru aktif di <strong>Master Data → Data Guru &amp; Akun</strong>.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden max-h-[60vh] overflow-y-auto">
              {activeGuruAccounts.map((u) => {
                const kokuBusy = updatingCoordId === `${u.id}:isKokurikulerCoordinator`;
                const ekstraBusy = updatingCoordId === `${u.id}:isEkstrakurikulerCoordinator`;
                const isKoku = u.isKokurikulerCoordinator === true;
                const isEkstra = u.isEkstrakurikulerCoordinator === true;
                return (
                  <div
                    key={u.id}
                    className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {u.nama}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        {u.email || u.username}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(updatingCoordId)}
                        onClick={() =>
                          handleToggleCoordinator(u.id, 'isKokurikulerCoordinator', !isKoku)
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-60 ${
                          isKoku
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-600 border-slate-300 hover:border-emerald-400'
                        }`}
                      >
                        {isKoku && <Check className="w-3.5 h-3.5" />}
                        <span>{kokuBusy ? 'Menyimpan...' : 'Koord. Kokurikuler'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(updatingCoordId)}
                        onClick={() =>
                          handleToggleCoordinator(u.id, 'isEkstrakurikulerCoordinator', !isEkstra)
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-60 ${
                          isEkstra
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-600 border-slate-300 hover:border-indigo-400'
                        }`}
                      >
                        {isEkstra && <Check className="w-3.5 h-3.5" />}
                        <span>{ekstraBusy ? 'Menyimpan...' : 'Koord. Ekstra'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={() => setCoordModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Selesai
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
