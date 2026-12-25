import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileArchive,
  FileCheck2,
  FileImage,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  DatabaseState,
  RoleMode,
  SkAudienceType,
  SkDocCategory,
  SkDocument,
  UserAccount,
} from '../types/curriculum.ts';
import { formatIndonesianDate } from '../utils/timetableScheduler.ts';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

const MAX_FILE_BYTES = 650 * 1024; // 650 KB raw (~867 KB base64, safe under Firestore 1 MiB limit)

const ACCEPTED_EXT = '.pdf,.doc,.docx,.jpg,.jpeg,.png';

const CATEGORY_LABELS: Record<SkDocCategory, string> = {
  sk_pembagian_tugas: 'SK Pembagian Tugas',
  surat_tugas: 'Surat Tugas',
  lainnya: 'Dokumen Lainnya',
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function getFileIcon(mimeType: string) {
  if (mimeType.startsWith('image/')) return FileImage;
  if (mimeType === 'application/pdf') return FileCheck2;
  return FileText;
}

function triggerDownloadDataUrl(dataUrl: string, fileName: string) {
  try {
    const parts = dataUrl.split(',');
    if (parts.length !== 2) {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    const header = parts[0];
    const base64 = parts[1];
    const mimeMatch = /data:([^;]+);/.exec(header);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}

interface SkDokumenViewProps {
  db: DatabaseState;
  roleMode: RoleMode;
  currentUser: UserAccount;
  onSaveDocument: (
    payload: Omit<
      SkDocument,
      'id' | 'uploadedByUid' | 'uploadedByNama' | 'createdAt' | 'updatedAt'
    > & { id?: string },
  ) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function SkDokumenView({
  db,
  roleMode,
  currentUser,
  onSaveDocument,
  onDeleteDocument,
  onNotify,
}: SkDokumenViewProps) {
  const canManage = roleMode === 'kurikulum' && currentUser.role === 'kurikulum';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [searchText, setSearchText] = useState('');
  const [filterCategory, setFilterCategory] = useState<'all' | SkDocCategory>('all');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Form state
  const [judul, setJudul] = useState('');
  const [nomorSk, setNomorSk] = useState('');
  const [kategori, setKategori] = useState<SkDocCategory>('sk_pembagian_tugas');
  const [tanggalSk, setTanggalSk] = useState(() => new Date().toISOString().slice(0, 10));
  const [tahunAjaran, setTahunAjaran] = useState(db.config.tahunAjaran || '');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(
    db.config.semester === 'Genap' ? 'Genap' : 'Ganjil',
  );
  const [keterangan, setKeterangan] = useState('');
  const [audienceType, setAudienceType] = useState<SkAudienceType>('all');
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState('');

  // File state
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [fileSizeBytes, setFileSizeBytes] = useState(0);
  const [fileDataUrl, setFileDataUrl] = useState('');
  const [fileError, setFileError] = useState('');

  // Preview & delete confirm
  const [previewDoc, setPreviewDoc] = useState<SkDocument | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<SkDocument | null>(null);

  const allDocs = db.skDocuments ?? [];

  const staffWithEmail = useMemo(() => {
    const list = (db.users ?? []).filter(
      (u) => u.active && typeof u.email === 'string' && u.email.trim().length > 2,
    );
    return list
      .map((u) => ({
        id: u.id,
        nama: u.nama,
        email: u.email!.trim().toLowerCase(),
        roleLabel:
          u.role === 'kurikulum'
            ? 'Kurikulum'
            : u.role === 'kepala_sekolah'
              ? 'Kepala Sekolah'
              : 'Guru',
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [db.users]);

  const filteredStaffOptions = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return staffWithEmail;
    return staffWithEmail.filter(
      (s) => s.nama.toLowerCase().includes(q) || s.email.includes(q),
    );
  }, [staffWithEmail, teacherSearch]);

  const visibleDocs = useMemo(() => {
    const myEmail = (currentUser.email ?? '').trim().toLowerCase();
    const q = searchText.trim().toLowerCase();
    return allDocs.filter((item) => {
      if (!canManage && roleMode !== 'kepala_sekolah') {
        const isPublic = item.audienceType === 'all';
        const isAssigned = myEmail && item.targetEmails.includes(myEmail);
        if (!isPublic && !isAssigned) return false;
      }
      if (filterCategory !== 'all' && item.kategori !== filterCategory) return false;
      if (!q) return true;
      return (
        item.judul.toLowerCase().includes(q) ||
        item.nomorSk.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.keterangan.toLowerCase().includes(q) ||
        item.targetTeacherNames.some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [allDocs, canManage, roleMode, currentUser.email, searchText, filterCategory]);

  const stats = useMemo(() => {
    const skCount = visibleDocs.filter((d) => d.kategori === 'sk_pembagian_tugas').length;
    const stCount = visibleDocs.filter((d) => d.kategori === 'surat_tugas').length;
    return { total: visibleDocs.length, skCount, stCount };
  }, [visibleDocs]);

  const resetForm = () => {
    setEditingId(null);
    setJudul('');
    setNomorSk('');
    setKategori('sk_pembagian_tugas');
    setTanggalSk(new Date().toISOString().slice(0, 10));
    setTahunAjaran(db.config.tahunAjaran || '');
    setSemester(db.config.semester === 'Genap' ? 'Genap' : 'Ganjil');
    setKeterangan('');
    setAudienceType('all');
    setSelectedEmails([]);
    setTeacherSearch('');
    setFileName('');
    setMimeType('');
    setFileSizeBytes(0);
    setFileDataUrl('');
    setFileError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openCreateModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const openEditModal = (item: SkDocument) => {
    setEditingId(item.id);
    setJudul(item.judul);
    setNomorSk(item.nomorSk);
    setKategori(item.kategori);
    setTanggalSk(item.tanggalSk || new Date().toISOString().slice(0, 10));
    setTahunAjaran(item.tahunAjaran || db.config.tahunAjaran || '');
    setSemester(item.semester === 'Genap' ? 'Genap' : 'Ganjil');
    setKeterangan(item.keterangan);
    setAudienceType(item.audienceType);
    setSelectedEmails([...item.targetEmails]);
    setTeacherSearch('');
    setFileName(item.fileName);
    setMimeType(item.mimeType);
    setFileSizeBytes(item.fileSizeBytes);
    setFileDataUrl(item.fileDataUrl);
    setFileError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setShowFormModal(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setFileError(
        `Ukuran file ${formatFileSize(file.size)} melebihi batas maksimal 650 KB. Silakan kompres PDF/gambar terlebih dahulu.`,
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:')) {
        setFileError('File tidak dapat dibaca. Coba pilih file PDF, Word, atau gambar lain.');
        return;
      }
      setFileName(file.name.slice(0, 200));
      setMimeType(file.type || 'application/octet-stream');
      setFileSizeBytes(file.size);
      setFileDataUrl(result);
    };
    reader.onerror = () => {
      setFileError('Gagal membaca file dari perangkat Anda.');
    };
    reader.readAsDataURL(file);
  };

  const toggleTeacherEmail = (email: string) => {
    setSelectedEmails((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judul.trim()) {
      onNotify('error', 'Judul dokumen SK / Surat Tugas wajib diisi.');
      return;
    }
    if (!fileDataUrl || !fileName) {
      setFileError('Silakan unggah file SK atau Surat Tugas terlebih dahulu.');
      return;
    }
    if (audienceType === 'selected' && selectedEmails.length === 0) {
      onNotify('error', 'Pilih minimal satu guru penerima dokumen.');
      return;
    }

    const emailToName = new Map(staffWithEmail.map((s) => [s.email, s.nama]));
    const targetTeacherNames =
      audienceType === 'selected'
        ? selectedEmails.map((em) => emailToName.get(em) || em)
        : [];

    setSaving(true);
    try {
      await onSaveDocument({
        ...(editingId ? { id: editingId } : {}),
        judul: judul.trim(),
        nomorSk: nomorSk.trim(),
        kategori,
        tanggalSk,
        tahunAjaran: tahunAjaran.trim(),
        semester,
        keterangan: keterangan.trim(),
        fileName,
        mimeType: mimeType || 'application/pdf',
        fileSizeBytes,
        fileDataUrl,
        audienceType,
        targetEmails: audienceType === 'selected' ? selectedEmails : [],
        targetTeacherNames,
      });
      setShowFormModal(false);
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[#0D737D]/10 text-[#0D737D] border border-[#0D737D]/20 flex items-center justify-center shrink-0">
                <FileArchive className="w-5 h-5" />
              </span>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#142D45] tracking-tight">
                SK Pembagian Tugas & Surat Tugas
              </h1>
            </div>
            <p className="text-sm text-slate-600">
              {canManage
                ? 'Unggah SK pembagian tugas atau surat tugas resmi untuk dibagikan dan diunduh oleh guru.'
                : 'Daftar SK pembagian tugas dan surat tugas resmi yang dibagikan kepada Anda.'}
            </p>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 brand-btn-primary text-white text-sm font-semibold rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" />
              <span>Unggah SK / Surat Tugas</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-slate-100 text-xs text-slate-600 tabular-nums">
          <span>
            Total Dokumen: <strong className="text-slate-900">{stats.total}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            SK Pembagian Tugas: <strong className="text-slate-900">{stats.skCount}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Surat Tugas: <strong className="text-slate-900">{stats.stCount}</strong>
          </span>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Cari judul, nomor SK, nama file, atau nama guru..."
            className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0 overflow-x-auto pb-0.5 sm:pb-0">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'sk_pembagian_tugas', label: 'SK Pembagian Tugas' },
              { id: 'surat_tugas', label: 'Surat Tugas' },
              { id: 'lainnya', label: 'Lainnya' },
            ] as Array<{ id: 'all' | SkDocCategory; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterCategory(opt.id)}
              className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap transition-colors ${
                filterCategory === opt.id
                  ? 'bg-teal-50 border-teal-300 text-teal-900'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {/* Document List */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        {visibleDocs.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <span className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800">
                Belum ada dokumen SK atau Surat Tugas
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {canManage
                  ? 'Klik tombol "Unggah SK / Surat Tugas" untuk menyimpan dokumen resmi yang bisa langsung diunduh guru.'
                  : 'Dokumen yang diunggah Urusan Kurikulum untuk Anda akan tampil di halaman ini.'}
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Unggah Dokumen Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {visibleDocs.map((item) => {
              const Icon = getFileIcon(item.mimeType);
              const canPreview =
                item.mimeType === 'application/pdf' || item.mimeType.startsWith('image/');
              return (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        item.kategori === 'sk_pembagian_tugas'
                          ? 'bg-teal-50 text-teal-700 border-teal-200/70'
                          : item.kategori === 'surat_tugas'
                            ? 'bg-sky-50 text-sky-700 border-sky-200/70'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                        {item.judul}
                      </h2>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {CATEGORY_LABELS[item.kategori]}
                        {item.nomorSk ? ` · No: ${item.nomorSk}` : ''}
                        {item.tanggalSk ? ` · ${formatIndonesianDate(item.tanggalSk)}` : ''}
                        {item.tahunAjaran ? ` · TA ${item.tahunAjaran} (${item.semester})` : ''}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        File: <span className="font-medium text-slate-700">{item.fileName}</span> ·{' '}
                        {formatFileSize(item.fileSizeBytes)} · Penerima:{' '}
                        {item.audienceType === 'all' ? (
                          <span className="font-semibold text-teal-700">Semua Guru & Staf</span>
                        ) : (
                          <span className="font-medium text-slate-700">
                            {item.targetTeacherNames.slice(0, 4).join(', ')}
                            {item.targetTeacherNames.length > 4
                              ? ` +${item.targetTeacherNames.length - 4} lainnya`
                              : ''}
                          </span>
                        )}
                      </p>
                      {item.keterangan && (
                        <p className="text-xs text-slate-500 leading-relaxed pt-0.5">
                          {item.keterangan}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-13 lg:pl-0">
                    {canPreview && (
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(item)}
                        className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Pratinjau</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => triggerDownloadDataUrl(item.fileDataUrl, item.fileName)}
                      className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh</span>
                    </button>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-2 text-slate-600 hover:text-teal-700 bg-white border border-slate-200 rounded-lg hover:bg-teal-50 transition-colors"
                          title="Edit metadata atau ganti file"
                          aria-label={`Edit ${item.judul}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDoc(item)}
                          className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-2 text-slate-500 hover:text-rose-700 bg-white border border-slate-200 rounded-lg hover:bg-rose-50 transition-colors"
                          title="Hapus dokumen"
                          aria-label={`Hapus ${item.judul}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upload / Edit Modal */}
      {showFormModal && canManage && (
        <Modal
          open={showFormModal}
          onClose={() => setShowFormModal(false)}
          title={editingId ? 'Edit Dokumen SK / Surat Tugas' : 'Unggah SK / Surat Tugas'}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Dokumen <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Contoh: SK Pembagian Tugas Mengajar Semester Ganjil 2026/2027"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kategori
                </label>
                <select
                  value={kategori}
                  onChange={(e) => setKategori(e.target.value as SkDocCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                >
                  <option value="sk_pembagian_tugas">SK Pembagian Tugas</option>
                  <option value="surat_tugas">Surat Tugas</option>
                  <option value="lainnya">Dokumen Lainnya</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nomor SK / Surat
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={nomorSk}
                  onChange={(e) => setNomorSk(e.target.value)}
                  placeholder="Contoh: 421.3/012/SMP/2026"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tanggal SK / Surat
                </label>
                <input
                  type="date"
                  value={tanggalSk}
                  onChange={(e) => setTanggalSk(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tahun Ajaran
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={tahunAjaran}
                    onChange={(e) => setTahunAjaran(e.target.value)}
                    placeholder="2026/2027"
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Semester
                  </label>
                  <select
                    value={semester}
                    onChange={(e) =>
                      setSemester(e.target.value === 'Genap' ? 'Genap' : 'Ganjil')
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Keterangan Singkat
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Catatan tambahan atau instruksi untuk guru..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                />
              </div>
            </div>

            {/* File Upload Area */}
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    File Dokumen (PDF, DOC/DOCX, JPG/PNG · Maks. 650 KB)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {fileName
                      ? `Terpilih: ${fileName} (${formatFileSize(fileSizeBytes)})`
                      : 'Pilih file resmi yang telah ditandatangani.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_EXT}
                    onChange={handleFileChange}
                    className="hidden"
                    id="sk-file-input"
                  />
                  <label
                    htmlFor="sk-file-input"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{fileName ? 'Ganti File' : 'Pilih File'}</span>
                  </label>
                  {fileName && (
                    <button
                      type="button"
                      onClick={() => {
                        setFileName('');
                        setMimeType('');
                        setFileSizeBytes(0);
                        setFileDataUrl('');
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                      aria-label="Hapus file terpilih"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              {fileError && (
                <p className="text-xs font-medium text-rose-700">{fileError}</p>
              )}
            </div>

            {/* Audience Selector */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-700" />
                <span className="text-xs font-bold text-slate-800">Penerima Dokumen</span>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="sk-audience"
                    checked={audienceType === 'all'}
                    onChange={() => setAudienceType('all')}
                    className="text-teal-600 focus:ring-teal-500"
                  />
                  <span className="font-medium text-slate-800">
                    Semua Guru & Kepala Sekolah
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="sk-audience"
                    checked={audienceType === 'selected'}
                    onChange={() => setAudienceType('selected')}
                    className="text-teal-600 focus:ring-teal-500"
                  />
                  <span className="font-medium text-slate-800">
                    Guru Tertentu Saja ({selectedEmails.length} dipilih)
                  </span>
                </label>
              </div>

              {audienceType === 'selected' && (
                <div className="space-y-2 pt-1">
                  <input
                    type="text"
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
                    placeholder="Cari nama atau email guru..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  />
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {filteredStaffOptions.length === 0 ? (
                      <p className="p-3 text-xs text-slate-500 text-center">
                        Tidak ada akun guru dengan email aktif yang cocok.
                      </p>
                    ) : (
                      filteredStaffOptions.map((st) => {
                        const checked = selectedEmails.includes(st.email);
                        return (
                          <label
                            key={st.id}
                            className={`flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 ${
                              checked ? 'bg-teal-50/70' : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleTeacherEmail(st.email)}
                              className="w-3.5 h-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span className="font-medium text-slate-800 truncate">
                              {st.nama}
                            </span>
                            <span className="text-slate-400 truncate ml-auto">
                              {st.email}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-xl"
              >
                {saving
                  ? 'Menyimpan...'
                  : editingId
                    ? 'Simpan Perubahan'
                    : 'Simpan & Bagikan'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <Modal
          open={Boolean(previewDoc)}
          onClose={() => setPreviewDoc(null)}
          title={previewDoc.judul}
          maxWidth="max-w-4xl"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="tabular-nums">
                {previewDoc.fileName} · {formatFileSize(previewDoc.fileSizeBytes)}
                {previewDoc.nomorSk ? ` · No: ${previewDoc.nomorSk}` : ''}
              </span>
              <button
                type="button"
                onClick={() =>
                  triggerDownloadDataUrl(previewDoc.fileDataUrl, previewDoc.fileName)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh File</span>
              </button>
            </div>
            {previewDoc.mimeType.startsWith('image/') ? (
              <div className="bg-slate-100 rounded-xl p-3 flex items-center justify-center max-h-[70vh] overflow-auto">
                <img
                  src={previewDoc.fileDataUrl}
                  alt={previewDoc.judul}
                  className="max-w-full max-h-[65vh] rounded-lg object-contain"
                />
              </div>
            ) : (
              <iframe
                title={previewDoc.judul}
                src={previewDoc.fileDataUrl}
                className="w-full h-[70vh] rounded-xl border border-slate-200 bg-slate-50"
              />
            )}
          </div>
        </Modal>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmDeleteDoc)}
        title="Hapus Dokumen SK / Surat Tugas?"
        message={
          confirmDeleteDoc
            ? `Dokumen "${confirmDeleteDoc.judul}" akan dihapus permanen dan tidak lagi dapat diunduh guru.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        danger
        onCancel={() => setConfirmDeleteDoc(null)}
        onConfirm={async () => {
          if (!confirmDeleteDoc) return;
          const targetId = confirmDeleteDoc.id;
          setConfirmDeleteDoc(null);
          await onDeleteDocument(targetId);
        }}
      />
    </div>
  );
}
