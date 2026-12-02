import React, { useMemo, useState } from 'react';
import { Mail, Pencil, Plus, Shield, Trash2, UserCheck, UserX } from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../services/firestoreSync.ts';
import type { DatabaseState, RoleMode, UserAccount } from '../types/curriculum.ts';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

interface UserManagementTabProps {
  db: DatabaseState;
  users: UserAccount[];
  currentUser: UserAccount | null;
  onCreateUser: (payload: {
    email: string;
    nama: string;
    role: RoleMode;
    subjectIds: string[];
    waliClassId: string;
    active: boolean;
  }) => Promise<void>;
  onUpdateUser: (
    id: string,
    payload: {
      nama?: string;
      role?: RoleMode;
      subjectIds?: string[];
      waliClassId?: string;
      active?: boolean;
    },
  ) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
}

export function UserManagementTab({
  db,
  users,
  currentUser,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
}: UserManagementTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [formEmail, setFormEmail] = useState('');
  const [formNama, setFormNama] = useState('');
  const [formRole, setFormRole] = useState<RoleMode>('guru');
  const [formSubjectIds, setFormSubjectIds] = useState<string[]>([]);
  const [formWaliClassId, setFormWaliClassId] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<UserAccount | null>(null);

  const subjectMap = useMemo(
    () => new Map(db.subjects.map((s) => [s.id, s])),
    [db.subjects],
  );
  const classMap = useMemo(
    () => new Map(db.classes.map((c) => [c.id, c])),
    [db.classes],
  );

  // Build quick-fill suggestions from existing Subjects and Classes
  const teacherPresets = useMemo(() => {
    const map = new Map<
      string,
      {
        nama: string;
        subjectIds: string[];
        waliClassId: string;
        labels: string[];
      }
    >();

    for (const sub of db.subjects) {
      const name = sub.guruPengampu.trim();
      if (!name || name === '-') continue;
      const key = name.toLowerCase();
      const entry = map.get(key) ?? {
        nama: name,
        subjectIds: [],
        waliClassId: '',
        labels: [],
      };
      if (!entry.subjectIds.includes(sub.id)) {
        entry.subjectIds.push(sub.id);
        entry.labels.push(sub.kode);
      }
      map.set(key, entry);
    }

    for (const cls of db.classes) {
      const name = cls.waliKelas.trim();
      if (!name || name === '-') continue;
      const key = name.toLowerCase();
      const entry = map.get(key) ?? {
        nama: name,
        subjectIds: [],
        waliClassId: '',
        labels: [],
      };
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

  const openCreateModal = () => {
    setEditingUser(null);
    setFormEmail('');
    setFormNama('');
    setFormRole('guru');
    setFormSubjectIds([]);
    setFormWaliClassId('');
    setFormActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (user: UserAccount) => {
    setEditingUser(user);
    setFormEmail(user.email ?? user.username);
    setFormNama(user.nama);
    setFormRole(user.role);
    setFormSubjectIds(user.subjectIds ?? []);
    setFormWaliClassId(user.waliClassId ?? '');
    setFormActive(user.active);
    setFormError(null);
    setModalOpen(true);
  };

  const handleApplyPreset = (presetKey: string) => {
    if (!presetKey) return;
    const preset = teacherPresets.find(
      (p) => p.nama.toLowerCase() === presetKey,
    );
    if (!preset) return;
    setFormNama(preset.nama);
    setFormRole('guru');
    setFormSubjectIds(preset.subjectIds);
    setFormWaliClassId(preset.waliClassId);
  };

  const toggleSubject = (subId: string) => {
    setFormSubjectIds((prev) =>
      prev.includes(subId) ? prev.filter((id) => id !== subId) : [...prev, subId],
    );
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
      setFormError('Nama lengkap wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        await onUpdateUser(editingUser.id, {
          nama: formNama.trim(),
          role: formRole,
          subjectIds: formRole === 'guru' ? formSubjectIds : [],
          waliClassId: formRole === 'guru' ? formWaliClassId : '',
          active: formActive,
        });
      } else {
        await onCreateUser({
          email: cleanEmail,
          nama: formNama.trim(),
          role: formRole,
          subjectIds: formRole === 'guru' ? formSubjectIds : [],
          waliClassId: formRole === 'guru' ? formWaliClassId : '',
          active: formActive,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan akun pengguna.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            Daftarkan alamat email Google / Belajar.id masing-masing guru mapel atau wali kelas agar dapat masuk dari HP maupun laptop dengan data sekolah yang otomatis tersinkronisasi.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Email Guru</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Email Google / Belajar.id</th>
                <th className="py-3 px-4">Nama Pengguna</th>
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
                <td className="py-3 px-4 text-right text-xs text-slate-400">
                  Bawaan
                </td>
              </tr>

              {users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 text-xs">
                    Belum ada akun guru tambahan. Klik &ldquo;Tambah Email Guru&rdquo; untuk mendaftarkan email Belajar.id / Gmail rekan guru.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf =
                    currentUser?.email?.toLowerCase() === (u.email ?? '').toLowerCase();
                  const waliCls = u.waliClassId ? classMap.get(u.waliClassId) : null;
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
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {u.role === 'kurikulum' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800">
                            <Shield className="w-3.5 h-3.5" />
                            <span>Urusan Kurikulum</span>
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-700">
                            Guru Mapel
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {u.role === 'kurikulum' ? (
                          <span className="text-xs text-slate-500">
                            Akses seluruh mata pelajaran
                          </span>
                        ) : u.subjectIds.length === 0 ? (
                          <span className="text-xs text-slate-400">
                            Belum ditugaskan
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {u.subjectIds.map((sid) => {
                              const sub = subjectMap.get(sid);
                              if (!sub) return null;
                              return (
                                <span
                                  key={sid}
                                  title={sub.nama}
                                  className="px-1.5 py-0.5 text-[11px] font-mono bg-slate-100 border border-slate-200 text-slate-700 rounded"
                                >
                                  {sub.kode}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {u.role === 'kurikulum'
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
                          title="Edit peran atau mata pelajaran"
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingUser
            ? `Edit Akses: ${editingUser.email || editingUser.username}`
            : 'Tambah Akses Email Guru / Kurikulum'
        }
        subtitle="Atur alamat email Google serta hak akses mata pelajaran dan kelas perwalian."
        maxWidth="max-w-xl"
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
                defaultValue=""
                onChange={(e) => handleApplyPreset(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">— Pilih nama guru untuk mengisi mapel &amp; wali kelas otomatis —</option>
                {teacherPresets.map((p) => (
                  <option key={p.nama.toLowerCase()} value={p.nama.toLowerCase()}>
                    {p.nama} ({p.labels.join(', ')})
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
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Peran Akun
              </label>
              <select
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as RoleMode)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="guru">Guru Mapel / Wali Kelas</option>
                <option value="kurikulum">Urusan Kurikulum (Admin)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lengkap
            </label>
            <input
              type="text"
              required
              value={formNama}
              onChange={(e) => setFormNama(e.target.value)}
              placeholder="Budi Santoso, S.Pd."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {formRole === 'guru' && (
            <>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Mata Pelajaran yang Diampu ({formSubjectIds.length} dipilih)
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setFormSubjectIds(db.subjects.map((s) => s.id))
                      }
                      className="text-teal-700 hover:underline"
                    >
                      Pilih Semua
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setFormSubjectIds([])}
                      className="text-slate-500 hover:underline"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50/50">
                  {db.subjects.map((sub) => {
                    const checked = formSubjectIds.includes(sub.id);
                    return (
                      <label
                        key={sub.id}
                        className={`flex items-start gap-2 p-2 rounded-md border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-teal-50/70 border-teal-300 text-slate-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSubject(sub.id)}
                          className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                        />
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {sub.kode} · {sub.nama}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {sub.guruPengampu}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Penugasan Wali Kelas (Opsional)
                </label>
                <select
                  value={formWaliClassId}
                  onChange={(e) => setFormWaliClassId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="">Bukan Wali Kelas</option>
                  {db.classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      Wali Kelas {cls.nama} ({cls.waliKelas})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Wali kelas dapat mengisi absensi &amp; catatan wali pada kelas perwaliannya.
                </p>
              </div>
            </>
          )}

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={formActive}
              onChange={(e) => setFormActive(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Akun aktif dan diizinkan masuk ke SiKurma</span>
          </label>

          <div className="pt-2 flex justify-end gap-3">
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
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Akun'}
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
