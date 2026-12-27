import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck2,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Image as ImageIcon,
  NotebookPen,
  Pencil,
  Plus,
  Printer,
  Save,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  ActivityAttendanceItem,
  ActivityAttendanceStatus,
  ActivityJournalEntry,
  ActivityProgram,
  ActivityType,
  DatabaseState,
  RoleMode,
  UserAccount,
} from '../types/curriculum.ts';
import { sortClasses } from '../utils/classOrder.ts';
import { sortStudentsByAbsen } from '../utils/studentOrder.ts';
import {
  buildMasterTeacherOptions,
  normalizeTeacherName,
} from '../utils/teacherDirectory.ts';
import { KopSuratHeader } from './KopSuratHeader.tsx';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

interface KokurikulerEkstraViewProps {
  db: DatabaseState;
  currentUser: UserAccount;
  roleMode: RoleMode;
  onSaveAttendance: (payload: {
    programId: string;
    programNama: string;
    type: ActivityType;
    tanggal: string;
    records: Record<string, ActivityAttendanceItem>;
  }) => Promise<void>;
  onSaveJournal: (payload: {
    id?: string;
    programId: string;
    programNama: string;
    type: ActivityType;
    tanggal: string;
    pertemuanKe: number;
    materi: string;
    uraianKegiatan: string;
    tindakLanjut: string;
    teacherNames: string[];
    presentCount: number;
    izinCount: number;
    sakitCount: number;
    alpaCount: number;
    fotoDataUrl?: string;
  }) => Promise<void>;
  onDeleteJournal: (journalId: string) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

type InnerSubTab = 'absensi' | 'jurnal' | 'rekap';

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateId(iso: string): string {
  if (!iso) return '-';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const mIdx = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${months[mIdx] ?? parts[1]} ${parts[0]}`;
}

function estimateDataUrlKb(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
}

async function compressActivityPhotoToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File yang dipilih harus berupa gambar (JPG, PNG, WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      el.src = objectUrl;
    });

    const attempts: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 960, quality: 0.68 },
      { maxDim: 800, quality: 0.58 },
      { maxDim: 640, quality: 0.48 },
    ];

    for (const { maxDim, quality } of attempts) {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tidak mendukung kompresi foto.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 195000) {
        return dataUrl;
      }
    }
    throw new Error('Ukuran foto terlalu besar. Silakan pilih foto dengan resolusi lebih kecil.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function KokurikulerEkstraView({
  db,
  currentUser,
  roleMode: _roleMode,
  onSaveAttendance,
  onSaveJournal,
  onDeleteJournal,
  onNotify,
}: KokurikulerEkstraViewProps) {
  void _roleMode;
  const isKurikulum = currentUser.role === 'kurikulum';
  const isKepsek = currentUser.role === 'kepala_sekolah';
  const canEditKoku = isKurikulum || (currentUser.role === 'guru' && currentUser.isKokurikulerCoordinator === true);
  const canEditEkstra = isKurikulum || (currentUser.role === 'guru' && currentUser.isEkstrakurikulerCoordinator === true);

  const allowedTypes = useMemo<ActivityType[]>(() => {
    if (isKurikulum || isKepsek) return ['kokurikuler', 'ekstrakurikuler'];
    const list: ActivityType[] = [];
    if (currentUser.isKokurikulerCoordinator) list.push('kokurikuler');
    if (currentUser.isEkstrakurikulerCoordinator) list.push('ekstrakurikuler');
    return list;
  }, [isKurikulum, isKepsek, currentUser.isKokurikulerCoordinator, currentUser.isEkstrakurikulerCoordinator]);

  const [selectedType, setSelectedType] = useState<ActivityType>(
    () => allowedTypes[0] ?? 'kokurikuler',
  );
  const [innerTab, setInnerTab] = useState<InnerSubTab>('absensi');
  const [selectedProgramId, setSelectedProgramId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const [attendanceDraft, setAttendanceDraft] = useState<Record<string, ActivityAttendanceItem>>({});
  const [savingAtt, setSavingAtt] = useState(false);

  // Journal form modal
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [editingJournal, setEditingJournal] = useState<ActivityJournalEntry | null>(null);
  const [jrDate, setJrDate] = useState(todayIso);
  const [jrMeetingNo, setJrMeetingNo] = useState(1);
  const [jrMateriPreset, setJrMateriPreset] = useState('');
  const [jrMateriCustom, setJrMateriCustom] = useState('');
  const [jrUraian, setJrUraian] = useState('');
  const [jrTindakLanjut, setJrTindakLanjut] = useState('');
  const [jrTeacherNames, setJrTeacherNames] = useState<string[]>([]);
  const [jrFotoDataUrl, setJrFotoDataUrl] = useState('');
  const [uploadingFoto, setUploadingFoto] = useState(false);
  const fotoInputRef = useRef<HTMLInputElement | null>(null);
  const [previewPhotoJournal, setPreviewPhotoJournal] = useState<ActivityJournalEntry | null>(null);
  const [savingJournal, setSavingJournal] = useState(false);
  const [deleteJournalTarget, setDeleteJournalTarget] = useState<ActivityJournalEntry | null>(null);

  const [printMode, setPrintMode] = useState<'absensi' | 'jurnal' | 'rekap' | null>(null);

  useEffect(() => {
    if (!allowedTypes.includes(selectedType) && allowedTypes.length > 0) {
      setSelectedType(allowedTypes[0]);
    }
  }, [allowedTypes, selectedType]);

  const orderedClasses = useMemo(() => sortClasses(db.classes), [db.classes]);
  const classMap = useMemo(
    () => new Map(orderedClasses.map((c) => [c.id, c])),
    [orderedClasses],
  );
  const classRankMap = useMemo(
    () => new Map(orderedClasses.map((c, idx) => [c.id, idx])),
    [orderedClasses],
  );

  const activePrograms = useMemo(
    () =>
      (db.activityPrograms ?? []).filter(
        (p) => p.type === selectedType && p.active !== false,
      ),
    [db.activityPrograms, selectedType],
  );

  useEffect(() => {
    if (!activePrograms.some((p) => p.id === selectedProgramId)) {
      setSelectedProgramId(activePrograms[0]?.id ?? '');
    }
  }, [activePrograms, selectedProgramId]);

  const selectedProgram: ActivityProgram | null = useMemo(
    () => activePrograms.find((p) => p.id === selectedProgramId) ?? null,
    [activePrograms, selectedProgramId],
  );

  const canEditSelected = selectedType === 'kokurikuler' ? canEditKoku : canEditEkstra;

  // Ordered participants: VII -> VIII -> IX, then No. Absen / Nama
  const participants = useMemo(() => {
    if (!selectedProgram) return [];
    const idSet = new Set(selectedProgram.studentIds);
    const list = db.students.filter((s) => idSet.has(s.id));
    const grouped = new Map<string, typeof list>();
    for (const s of list) {
      const arr = grouped.get(s.classId) ?? [];
      arr.push(s);
      grouped.set(s.classId, arr);
    }
    const result: typeof list = [];
    for (const cls of orderedClasses) {
      result.push(...sortStudentsByAbsen(grouped.get(cls.id) ?? []));
    }
    for (const [cid, arr] of grouped.entries()) {
      if (!classRankMap.has(cid)) {
        result.push(...sortStudentsByAbsen(arr));
      }
    }
    return result;
  }, [selectedProgram, db.students, orderedClasses, classRankMap]);

  const programAttendances = useMemo(
    () =>
      (db.activityAttendances ?? []).filter(
        (a) => a.programId === selectedProgramId,
      ),
    [db.activityAttendances, selectedProgramId],
  );

  const existingAttForDate = useMemo(
    () => programAttendances.find((a) => a.tanggal === selectedDate) ?? null,
    [programAttendances, selectedDate],
  );

  const programJournals = useMemo(
    () =>
      (db.activityJournals ?? [])
        .filter((j) => j.programId === selectedProgramId)
        .sort((a, b) => {
          if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
          return b.pertemuanKe - a.pertemuanKe;
        }),
    [db.activityJournals, selectedProgramId],
  );

  // Teacher choices for journal form
  const availableTeachers = useMemo(() => {
    const map = new Map<string, string>();
    for (const name of selectedProgram?.teacherNames ?? []) {
      const k = normalizeTeacherName(name);
      if (k && !map.has(k)) map.set(k, name);
    }
    for (const opt of buildMasterTeacherOptions(db)) {
      const k = normalizeTeacherName(opt.nama);
      if (k && !map.has(k)) map.set(k, opt.nama);
    }
    for (const u of db.users ?? []) {
      if (!u.active) continue;
      const k = normalizeTeacherName(u.nama);
      if (k && !map.has(k)) map.set(k, u.nama);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [selectedProgram, db]);

  // Sync draft when program or date changes
  useEffect(() => {
    if (!selectedProgram) {
      setAttendanceDraft({});
      return;
    }
    const next: Record<string, ActivityAttendanceItem> = {};
    for (const s of participants) {
      const saved = existingAttForDate?.records[s.id];
      next[s.id] = saved
        ? { status: saved.status, ...(saved.note ? { note: saved.note } : {}) }
        : { status: 'H' };
    }
    setAttendanceDraft(next);
  }, [selectedProgram, participants, existingAttForDate]);

  const attSummary = useMemo(() => {
    let H = 0;
    let I = 0;
    let S = 0;
    let A = 0;
    for (const s of participants) {
      const st = attendanceDraft[s.id]?.status ?? 'H';
      if (st === 'H') H += 1;
      else if (st === 'I') I += 1;
      else if (st === 'S') S += 1;
      else A += 1;
    }
    return { H, I, S, A, total: participants.length };
  }, [participants, attendanceDraft]);

  const setStudentStatus = (studentId: string, status: ActivityAttendanceStatus) => {
    setAttendanceDraft((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], status },
    }));
  };

  const setStudentNote = (studentId: string, note: string) => {
    setAttendanceDraft((prev) => ({
      ...prev,
      [studentId]: { status: prev[studentId]?.status ?? 'H', note },
    }));
  };

  const markAllPresent = () => {
    const next: Record<string, ActivityAttendanceItem> = {};
    for (const s of participants) {
      next[s.id] = { status: 'H', ...(attendanceDraft[s.id]?.note ? { note: attendanceDraft[s.id].note } : {}) };
    }
    setAttendanceDraft(next);
  };

  const handleSaveAttendance = async () => {
    if (!selectedProgram || !canEditSelected) return;
    setSavingAtt(true);
    try {
      await onSaveAttendance({
        programId: selectedProgram.id,
        programNama: selectedProgram.nama,
        type: selectedProgram.type,
        tanggal: selectedDate,
        records: attendanceDraft,
      });
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan absensi kegiatan.',
      );
    } finally {
      setSavingAtt(false);
    }
  };

  const openNewJournal = () => {
    if (!selectedProgram) return;
    setEditingJournal(null);
    setJrDate(selectedDate);
    setJrMeetingNo(programJournals.length + 1);
    const firstMateri = selectedProgram.materiList[0] ?? '';
    setJrMateriPreset(firstMateri || '__CUSTOM__');
    setJrMateriCustom('');
    setJrUraian('');
    setJrTindakLanjut('');
    setJrTeacherNames(
      selectedProgram.teacherNames.length > 0
        ? [...selectedProgram.teacherNames]
        : [currentUser.nama],
    );
    setJrFotoDataUrl('');
    setJournalModalOpen(true);
  };

  const openEditJournal = (j: ActivityJournalEntry) => {
    if (!selectedProgram) return;
    setEditingJournal(j);
    setJrDate(j.tanggal);
    setJrMeetingNo(j.pertemuanKe);
    if (selectedProgram.materiList.includes(j.materi)) {
      setJrMateriPreset(j.materi);
      setJrMateriCustom('');
    } else {
      setJrMateriPreset('__CUSTOM__');
      setJrMateriCustom(j.materi);
    }
    setJrUraian(j.uraianKegiatan);
    setJrTindakLanjut(j.tindakLanjut);
    setJrTeacherNames([...j.teacherNames]);
    setJrFotoDataUrl(j.fotoDataUrl ?? '');
    setJournalModalOpen(true);
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingFoto(true);
    try {
      const compressed = await compressActivityPhotoToDataUrl(file);
      setJrFotoDataUrl(compressed);
      onNotify?.('success', `Foto kegiatan siap disimpan (${estimateDataUrlKb(compressed)} KB).`);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Gagal memproses foto kegiatan.',
      );
    } finally {
      setUploadingFoto(false);
    }
  };

  const toggleJournalTeacher = (name: string) => {
    setJrTeacherNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );
  };

  const handleSubmitJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProgram) return;
    const materi =
      jrMateriPreset === '__CUSTOM__'
        ? jrMateriCustom.trim()
        : (jrMateriPreset || jrMateriCustom).trim();
    if (!materi) {
      onNotify?.('error', 'Pilih atau ketik materi kegiatan terlebih dahulu.');
      return;
    }

    // Pull attendance counts for the journal's date when available
    const matchedAtt = programAttendances.find((a) => a.tanggal === jrDate);
    const presentCount = matchedAtt ? matchedAtt.presentCount : (jrDate === selectedDate ? attSummary.H : 0);
    const izinCount = matchedAtt ? matchedAtt.izinCount : (jrDate === selectedDate ? attSummary.I : 0);
    const sakitCount = matchedAtt ? matchedAtt.sakitCount : (jrDate === selectedDate ? attSummary.S : 0);
    const alpaCount = matchedAtt ? matchedAtt.alpaCount : (jrDate === selectedDate ? attSummary.A : 0);

    setSavingJournal(true);
    try {
      await onSaveJournal({
        ...(editingJournal ? { id: editingJournal.id } : {}),
        programId: selectedProgram.id,
        programNama: selectedProgram.nama,
        type: selectedProgram.type,
        tanggal: jrDate,
        pertemuanKe: jrMeetingNo,
        materi,
        uraianKegiatan: jrUraian.trim(),
        tindakLanjut: jrTindakLanjut.trim(),
        teacherNames: jrTeacherNames,
        presentCount,
        izinCount,
        sakitCount,
        alpaCount,
        fotoDataUrl: jrFotoDataUrl,
      });
      setJournalModalOpen(false);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan jurnal kegiatan.',
      );
    } finally {
      setSavingJournal(false);
    }
  };

  const handleConfirmDeleteJournal = async () => {
    if (!deleteJournalTarget) return;
    try {
      await onDeleteJournal(deleteJournalTarget.id);
      setDeleteJournalTarget(null);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Gagal menghapus jurnal.',
      );
    }
  };

  // Cumulative attendance recap per participant
  const recapRows = useMemo(() => {
    const totalMeetings = programAttendances.length;
    return participants.map((s) => {
      let H = 0;
      let I = 0;
      let S = 0;
      let A = 0;
      for (const att of programAttendances) {
        const rec = att.records[s.id];
        if (!rec) continue;
        if (rec.status === 'H') H += 1;
        else if (rec.status === 'I') I += 1;
        else if (rec.status === 'S') S += 1;
        else A += 1;
      }
      const recorded = H + I + S + A;
      const pct = recorded > 0 ? Math.round((H / recorded) * 100) : 0;
      return {
        student: s,
        className: classMap.get(s.classId)?.nama ?? '-',
        H,
        I,
        S,
        A,
        totalMeetings,
        pct,
      };
    });
  }, [participants, programAttendances, classMap]);

  if (allowedTypes.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
        <Users className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="text-sm font-bold text-slate-800">
          Akses Khusus Koordinator
        </p>
        <p className="text-xs text-slate-500">
          Menu ini hanya tersedia untuk guru yang diberi tugas sebagai Koordinator Kokurikuler atau Ekstrakurikuler oleh admin Kurikulum.
        </p>
      </div>
    );
  }

  const typeLabel = selectedType === 'kokurikuler' ? 'Kokurikuler' : 'Ekstrakurikuler';

  const handlePrintNow = () => {
    document.body.classList.remove('print-portrait');
    if (printMode === 'absensi' || printMode === 'jurnal') {
      document.body.classList.add('print-portrait');
    }
    setTimeout(() => window.print(), 80);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Kokurikuler &amp; Ekstrakurikuler
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Absensi kehadiran peserta dan jurnal pelaksanaan kegiatan {typeLabel.toLowerCase()}.
            </p>
          </div>

          {allowedTypes.length > 1 && (
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
              {allowedTypes.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedType(t)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    selectedType === t
                      ? t === 'kokurikuler'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'kokurikuler' ? 'Kokurikuler' : 'Ekstrakurikuler'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Selector kegiatan + tanggal */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Pilih Kegiatan {typeLabel}
            </label>
            <select
              value={selectedProgramId}
              onChange={(e) => setSelectedProgramId(e.target.value)}
              className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {activePrograms.length === 0 ? (
                <option value="">Belum ada kegiatan {typeLabel.toLowerCase()} di Master Data</option>
              ) : (
                activePrograms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama} ({p.studentIds.length} siswa)
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Tanggal Kegiatan
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>

        {selectedProgram && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
            {selectedProgram.jadwal && (
              <span>
                <strong className="text-slate-800">Jadwal:</strong> {selectedProgram.jadwal}
              </span>
            )}
            <span>
              <strong className="text-slate-800">Pengampu:</strong>{' '}
              {selectedProgram.teacherNames.length > 0
                ? selectedProgram.teacherNames.join(', ')
                : 'Belum ditentukan'}
            </span>
            <span className="tabular-nums">
              <strong className="text-slate-800">Peserta:</strong> {participants.length} siswa
            </span>
          </div>
        )}
      </div>

      {!selectedProgram ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-2">
          <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Belum ada kegiatan {typeLabel} yang terdaftar
          </p>
          <p className="text-xs text-slate-500">
            Minta admin Urusan Kurikulum menambahkan kegiatan, materi, guru pengampu, dan peserta di menu <strong>Master Data → Kokurikuler &amp; Ekstra</strong>.
          </p>
        </div>
      ) : (
        <>
          {/* Sub-tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl self-start">
              {(
                [
                  ['absensi', 'Absensi Murid', CalendarCheck2],
                  ['jurnal', `Jurnal Kegiatan (${programJournals.length})`, NotebookPen],
                  ['rekap', 'Rekap Kehadiran', ClipboardList],
                ] as Array<[InnerSubTab, string, React.ComponentType<{ className?: string }>]>
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInnerTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    innerTab === id
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPrintMode(innerTab)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 self-start sm:self-auto"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>
                Cetak {innerTab === 'absensi' ? 'Absensi' : innerTab === 'jurnal' ? 'Jurnal' : 'Rekap'}
              </span>
            </button>
          </div>

          {/* SUB-TAB 1: ABSENSI MURID */}
          {innerTab === 'absensi' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
                <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                  <span className="font-bold text-slate-800">
                    {formatDateId(selectedDate)}
                  </span>
                  {existingAttForDate && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Tersimpan
                    </span>
                  )}
                  <span className="text-emerald-700 font-semibold">Hadir: {attSummary.H}</span>
                  <span className="text-sky-700 font-semibold">Izin: {attSummary.I}</span>
                  <span className="text-amber-700 font-semibold">Sakit: {attSummary.S}</span>
                  <span className="text-rose-700 font-semibold">Alpa: {attSummary.A}</span>
                </div>

                {canEditSelected && participants.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={markAllPresent}
                      className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                    >
                      Tandai Semua Hadir
                    </button>
                    <button
                      type="button"
                      disabled={savingAtt}
                      onClick={handleSaveAttendance}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingAtt ? 'Menyimpan...' : 'Simpan Absensi'}</span>
                    </button>
                  </div>
                )}
              </div>

              {participants.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Belum ada siswa peserta yang dipilih pada kegiatan ini. Tambahkan peserta di Master Data → Kokurikuler &amp; Ekstra.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 px-3 w-12 text-center">No</th>
                        <th className="py-2.5 px-3">Nama Siswa</th>
                        <th className="py-2.5 px-3 w-24">Kelas</th>
                        <th className="py-2.5 px-3 w-56 text-center">Kehadiran</th>
                        <th className="py-2.5 px-3 min-w-[180px]">Catatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {participants.map((s, idx) => {
                        const item = attendanceDraft[s.id] ?? { status: 'H' as ActivityAttendanceStatus };
                        const clsName = classMap.get(s.classId)?.nama ?? '-';
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 text-center text-slate-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">{s.nama}</div>
                              {s.nis && (
                                <div className="text-[11px] text-slate-400 tabular-nums">
                                  NIS: {s.nis}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 font-medium whitespace-nowrap">
                              {clsName}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center justify-center gap-1">
                                {(
                                  [
                                    ['H', 'Hadir', 'bg-emerald-600 border-emerald-600 text-white'],
                                    ['I', 'Izin', 'bg-sky-600 border-sky-600 text-white'],
                                    ['S', 'Sakit', 'bg-amber-500 border-amber-500 text-white'],
                                    ['A', 'Alpa', 'bg-rose-600 border-rose-600 text-white'],
                                  ] as Array<[ActivityAttendanceStatus, string, string]>
                                ).map(([code, label, activeCls]) => {
                                  const active = item.status === code;
                                  return (
                                    <button
                                      key={code}
                                      type="button"
                                      disabled={!canEditSelected}
                                      onClick={() => setStudentStatus(s.id, code)}
                                      className={`px-2.5 py-1 text-[11px] font-bold rounded-md border transition-colors disabled:opacity-60 ${
                                        active
                                          ? activeCls
                                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                      }`}
                                      title={label}
                                    >
                                      {code}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                disabled={!canEditSelected}
                                maxLength={200}
                                value={item.note ?? ''}
                                onChange={(e) => setStudentNote(s.id, e.target.value)}
                                placeholder="Keterangan (opsional)"
                                className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-50"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 2: JURNAL KEGIATAN */}
          {innerTab === 'jurnal' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  Catatan pelaksanaan, materi, guru pengampu, dan ringkasan kehadiran tiap pertemuan.
                </p>
                {canEditSelected && (
                  <button
                    type="button"
                    onClick={openNewJournal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-xl hover:bg-teal-800 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Buat Jurnal Kegiatan</span>
                  </button>
                )}
              </div>

              {programJournals.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-1.5">
                  <NotebookPen className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    Belum ada jurnal kegiatan tercatat
                  </p>
                  <p className="text-xs text-slate-500">
                    Klik <strong>Buat Jurnal Kegiatan</strong> untuk mendokumentasikan materi dan pelaksanaan pertemuan.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {programJournals.map((j) => (
                    <div
                      key={j.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md tabular-nums">
                              Pertemuan {j.pertemuanKe}
                            </span>
                            <span className="text-slate-500 tabular-nums">
                              {formatDateId(j.tanggal)}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 mt-1">
                            {j.materi}
                          </h3>
                        </div>

                        {canEditSelected && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditJournal(j)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                              title="Edit jurnal"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteJournalTarget(j)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                              title="Hapus jurnal"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {j.uraianKegiatan && (
                        <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                          {j.uraianKegiatan}
                        </p>
                      )}

                      {j.tindakLanjut && (
                        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                          <strong className="text-slate-800">Catatan / Tindak Lanjut:</strong>{' '}
                          {j.tindakLanjut}
                        </p>
                      )}

                      {j.fotoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoJournal(j)}
                          className="group relative inline-flex items-center gap-3 p-1.5 pr-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-teal-400 hover:bg-teal-50/40 transition-colors text-left"
                        >
                          <img
                            src={j.fotoDataUrl}
                            alt={`Dokumentasi ${j.materi}`}
                            className="w-20 h-14 object-cover rounded-lg border border-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 group-hover:text-teal-800">
                              <ImageIcon className="w-3.5 h-3.5" />
                              Lihat Foto Kegiatan
                            </span>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {estimateDataUrlKb(j.fotoDataUrl)} KB
                            </p>
                          </div>
                        </button>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                        <div>
                          <strong className="text-slate-700">Pengampu:</strong>{' '}
                          {j.teacherNames.length > 0 ? j.teacherNames.join(', ') : j.createdByNama}
                        </div>
                        <div className="flex items-center gap-2.5 tabular-nums font-semibold">
                          <span className="text-emerald-700">H: {j.presentCount}</span>
                          <span className="text-sky-700">I: {j.izinCount}</span>
                          <span className="text-amber-700">S: {j.sakitCount}</span>
                          <span className="text-rose-700">A: {j.alpaCount}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 3: REKAP KEHADIRAN */}
          {innerTab === 'rekap' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">
                  Rekap Kehadiran {selectedProgram.nama}
                </span>
                <span className="text-slate-600 tabular-nums">
                  Total Pertemuan Tercatat: <strong>{programAttendances.length}</strong>
                </span>
              </div>

              {recapRows.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Belum ada peserta terdaftar pada kegiatan ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 px-3 w-12 text-center">No</th>
                        <th className="py-2.5 px-3">Nama Siswa</th>
                        <th className="py-2.5 px-3 w-24">Kelas</th>
                        <th className="py-2.5 px-3 w-16 text-center text-emerald-700">H</th>
                        <th className="py-2.5 px-3 w-16 text-center text-sky-700">I</th>
                        <th className="py-2.5 px-3 w-16 text-center text-amber-700">S</th>
                        <th className="py-2.5 px-3 w-16 text-center text-rose-700">A</th>
                        <th className="py-2.5 px-3 w-24 text-center">% Hadir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs tabular-nums">
                      {recapRows.map((row, idx) => (
                        <tr key={row.student.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 text-center text-slate-500">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{row.student.nama}</td>
                          <td className="py-2.5 px-3 text-slate-700">{row.className}</td>
                          <td className="py-2.5 px-3 text-center font-semibold text-emerald-700">{row.H}</td>
                          <td className="py-2.5 px-3 text-center text-sky-700">{row.I}</td>
                          <td className="py-2.5 px-3 text-center text-amber-700">{row.S}</td>
                          <td className="py-2.5 px-3 text-center text-rose-700">{row.A}</td>
                          <td className="py-2.5 px-3 text-center font-bold text-slate-900">{row.pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Modal Form Jurnal */}
      <Modal
        open={journalModalOpen}
        onClose={() => setJournalModalOpen(false)}
        title={editingJournal ? 'Edit Jurnal Kegiatan' : 'Buat Jurnal Kegiatan'}
        subtitle={`${typeLabel}: ${selectedProgram?.nama ?? ''}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmitJournal} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Kegiatan
              </label>
              <input
                type="date"
                required
                value={jrDate}
                onChange={(e) => setJrDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pertemuan Ke-
              </label>
              <input
                type="number"
                required
                min={1}
                max={200}
                value={jrMeetingNo}
                onChange={(e) => setJrMeetingNo(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Materi Kegiatan
            </label>
            {(selectedProgram?.materiList.length ?? 0) > 0 && (
              <select
                value={jrMateriPreset}
                onChange={(e) => setJrMateriPreset(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {selectedProgram!.materiList.map((m, idx) => (
                  <option key={`${m}-${idx}`} value={m}>
                    {m}
                  </option>
                ))}
                <option value="__CUSTOM__">— Tulis Materi Lainnya —</option>
              </select>
            )}
            {(jrMateriPreset === '__CUSTOM__' || (selectedProgram?.materiList.length ?? 0) === 0) && (
              <input
                type="text"
                required
                maxLength={200}
                value={jrMateriCustom}
                onChange={(e) => setJrMateriCustom(e.target.value)}
                placeholder="Ketik judul / topik materi kegiatan..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            )}
          </div>

          {/* Guru Pengampu */}
          <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <label className="block text-xs font-semibold text-slate-800">
              Guru Pengampu / Pembina yang Bertugas ({jrTeacherNames.length})
            </label>
            <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {availableTeachers.map((name) => {
                const checked = jrTeacherNames.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleJournalTeacher(name)}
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
                    <span className="truncate">{name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Uraian Pelaksanaan Kegiatan
            </label>
            <textarea
              rows={3}
              maxLength={2000}
              value={jrUraian}
              onChange={(e) => setJrUraian(e.target.value)}
              placeholder="Tuliskan langkah pelaksanaan, hasil/capaian siswa, atau aktivitas utama..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan / Kendala / Tindak Lanjut (Opsional)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={jrTindakLanjut}
              onChange={(e) => setJrTindakLanjut(e.target.value)}
              placeholder="Catatan evaluasi atau rencana pertemuan berikutnya..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {/* Upload Foto Dokumentasi */}
          <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Camera className="w-3.5 h-3.5 text-teal-700" />
                Foto Dokumentasi Kegiatan (Opsional)
              </label>
              {jrFotoDataUrl && (
                <span className="text-[11px] font-medium text-teal-700 tabular-nums">
                  {estimateDataUrlKb(jrFotoDataUrl)} KB
                </span>
              )}
            </div>

            <input
              ref={fotoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoFileChange}
              className="hidden"
            />

            {jrFotoDataUrl ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-2.5 rounded-xl border border-slate-200">
                <img
                  src={jrFotoDataUrl}
                  alt="Preview dokumentasi kegiatan"
                  className="w-full sm:w-40 h-28 object-cover rounded-lg border border-slate-200 shrink-0"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingFoto}
                    onClick={() => fotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingFoto ? 'Memproses...' : 'Ganti Foto'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingFoto}
                    onClick={() => setJrFotoDataUrl('')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-60"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Hapus Foto</span>
                  </button>
                  <p className="w-full text-[11px] text-slate-500">
                    Foto otomatis dikompresi agar hemat ruang penyimpanan dan cepat dimuat.
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingFoto}
                onClick={() => fotoInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-1.5 py-5 px-4 rounded-xl border-2 border-dashed border-slate-300 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-800 hover:bg-teal-50/30 transition-colors disabled:opacity-60"
              >
                <Upload className="w-5 h-5 text-teal-700" />
                <span className="text-xs font-semibold">
                  {uploadingFoto ? 'Mengompresi foto...' : 'Pilih / Upload Foto Kegiatan'}
                </span>
                <span className="text-[11px] text-slate-400">
                  Format JPG, PNG, atau WebP (otomatis dikompresi)
                </span>
              </button>
            )}
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setJournalModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingJournal}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {savingJournal ? 'Menyimpan...' : 'Simpan Jurnal'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteJournalTarget)}
        title="Hapus Jurnal Kegiatan?"
        message={`Jurnal pertemuan ke-${deleteJournalTarget?.pertemuanKe ?? ''} (${deleteJournalTarget?.materi ?? ''}) akan dihapus permanen.`}
        confirmLabel="Hapus"
        onCancel={() => setDeleteJournalTarget(null)}
        onConfirm={handleConfirmDeleteJournal}
        danger
      />

      {/* Print Preview */}
      {selectedProgram && printMode && (
        <PrintPreviewModal
          open={Boolean(printMode)}
          onClose={() => setPrintMode(null)}
          title={
            printMode === 'absensi'
              ? `Daftar Hadir ${typeLabel}`
              : printMode === 'jurnal'
                ? `Jurnal Kegiatan ${typeLabel}`
                : `Rekap Kehadiran ${typeLabel}`
          }
          subtitle={selectedProgram.nama}
          paperOrientation="portrait"
          onPrintNow={handlePrintNow}
        >
          <div className="space-y-4 text-slate-900">
            <KopSuratHeader
              config={db.config}
              compact
              extraLine={`${typeLabel} · Semester ${db.config.semester} TA ${db.config.tahunAjaran}`}
            />
            <div className="text-center space-y-0.5">
              <h3 className="text-base font-bold uppercase">
                {printMode === 'absensi'
                  ? `DAFTAR HADIR ${typeLabel.toUpperCase()}`
                  : printMode === 'jurnal'
                    ? `JURNAL KEGIATAN ${typeLabel.toUpperCase()}`
                    : `REKAP KEHADIRAN ${typeLabel.toUpperCase()}`}
              </h3>
              <p className="text-xs text-slate-600">
                {selectedProgram.nama}
                {printMode === 'absensi' ? ` · ${formatDateId(selectedDate)}` : ''}
                {selectedProgram.jadwal ? ` · ${selectedProgram.jadwal}` : ''}
              </p>
            </div>

            {printMode === 'absensi' && (
              <table className="w-full border-collapse border border-slate-800 text-[11px]">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-800 px-2 py-1.5 w-10 text-center">No</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-left">Nama Siswa</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-20 text-center">Kelas</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-16 text-center">Status</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {participants.map((s, idx) => {
                    const item = attendanceDraft[s.id] ?? { status: 'H' };
                    return (
                      <tr key={s.id}>
                        <td className="border border-slate-800 px-2 py-1 text-center tabular-nums">{idx + 1}</td>
                        <td className="border border-slate-800 px-2 py-1">{s.nama}</td>
                        <td className="border border-slate-800 px-2 py-1 text-center">{classMap.get(s.classId)?.nama ?? '-'}</td>
                        <td className="border border-slate-800 px-2 py-1 text-center font-bold">{item.status}</td>
                        <td className="border border-slate-800 px-2 py-1">{item.note ?? ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {printMode === 'jurnal' && (
              <table className="w-full border-collapse border border-slate-800 text-[10.5px]">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-800 px-1.5 py-1.5 w-10 text-center">Pert.</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-24 text-center">Tanggal</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-left">Materi &amp; Uraian</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-32 text-left">Pengampu</th>
                    <th className="border border-slate-800 px-1.5 py-1.5 w-24 text-center">H / I / S / A</th>
                    <th className="border border-slate-800 px-1.5 py-1.5 w-24 text-center">Foto</th>
                  </tr>
                </thead>
                <tbody>
                  {[...programJournals].reverse().map((j) => (
                    <tr key={j.id}>
                      <td className="border border-slate-800 px-1.5 py-1 text-center tabular-nums font-semibold">{j.pertemuanKe}</td>
                      <td className="border border-slate-800 px-2 py-1 text-center tabular-nums">{formatDateId(j.tanggal)}</td>
                      <td className="border border-slate-800 px-2 py-1 align-top">
                        <div className="font-bold">{j.materi}</div>
                        {j.uraianKegiatan && <div className="mt-0.5 text-slate-700">{j.uraianKegiatan}</div>}
                        {j.tindakLanjut && <div className="mt-0.5 italic text-slate-600">Tindak lanjut: {j.tindakLanjut}</div>}
                      </td>
                      <td className="border border-slate-800 px-2 py-1 align-top">{j.teacherNames.join(', ')}</td>
                      <td className="border border-slate-800 px-1.5 py-1 text-center tabular-nums">
                        {j.presentCount} / {j.izinCount} / {j.sakitCount} / {j.alpaCount}
                      </td>
                      <td className="border border-slate-800 px-1 py-1 text-center align-middle">
                        {j.fotoDataUrl ? (
                          <img
                            src={j.fotoDataUrl}
                            alt={`Foto ${j.materi}`}
                            className="w-20 h-14 object-cover mx-auto rounded-xs border border-slate-300"
                          />
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {printMode === 'rekap' && (
              <table className="w-full border-collapse border border-slate-800 text-[11px]">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-800 px-2 py-1.5 w-10 text-center">No</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-left">Nama Siswa</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-20 text-center">Kelas</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-12 text-center">H</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-12 text-center">I</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-12 text-center">S</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-12 text-center">A</th>
                    <th className="border border-slate-800 px-2 py-1.5 w-16 text-center">% Hadir</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {recapRows.map((row, idx) => (
                    <tr key={row.student.id}>
                      <td className="border border-slate-800 px-2 py-1 text-center">{idx + 1}</td>
                      <td className="border border-slate-800 px-2 py-1">{row.student.nama}</td>
                      <td className="border border-slate-800 px-2 py-1 text-center">{row.className}</td>
                      <td className="border border-slate-800 px-2 py-1 text-center font-semibold">{row.H}</td>
                      <td className="border border-slate-800 px-2 py-1 text-center">{row.I}</td>
                      <td className="border border-slate-800 px-2 py-1 text-center">{row.S}</td>
                      <td className="border border-slate-800 px-2 py-1 text-center">{row.A}</td>
                      <td className="border border-slate-800 px-2 py-1 text-center font-bold">{row.pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
              <div>
                <p>Mengetahui,</p>
                <p>Kepala Sekolah</p>
                <p className="mt-14 font-bold underline">{db.config.kepalaSekolah || '-'}</p>
                <p className="tabular-nums">NIP. {db.config.nipKepalaSekolah || '-'}</p>
              </div>
              <div>
                <p>{db.config.kota || '........................'}, {formatDateId(selectedDate)}</p>
                <p>Koordinator {typeLabel}</p>
                <p className="mt-14 font-bold underline">{currentUser.nama || '-'}</p>
                <p className="tabular-nums">NIP. {currentUser.nip || '-'}</p>
              </div>
            </div>
          </div>
        </PrintPreviewModal>
      )}

      {/* Preview Foto Kegiatan */}
      <Modal
        open={Boolean(previewPhotoJournal)}
        onClose={() => setPreviewPhotoJournal(null)}
        title={`Foto Dokumentasi Pertemuan ${previewPhotoJournal?.pertemuanKe ?? ''}`}
        subtitle={
          previewPhotoJournal
            ? `${previewPhotoJournal.materi} · ${formatDateId(previewPhotoJournal.tanggal)}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {previewPhotoJournal?.fotoDataUrl && (
          <div className="space-y-3">
            <img
              src={previewPhotoJournal.fotoDataUrl}
              alt={`Dokumentasi ${previewPhotoJournal.materi}`}
              className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-100 border border-slate-200"
            />
            {previewPhotoJournal.uraianKegiatan && (
              <p className="text-xs text-slate-600 whitespace-pre-line">
                {previewPhotoJournal.uraianKegiatan}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
