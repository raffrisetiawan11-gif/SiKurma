import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Cloud,
  Edit3,
  Layers,
  Loader2,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CurriculumTpEntry,
  DatabaseState,
  Subject,
  SubjectCurriculum,
  UserAccount,
} from '../types/curriculum.ts';
import { generateCpTpMasterAi } from '../utils/aiClient.ts';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

export interface SaveSubjectCurriculumPayload {
  subjectId: string;
  cpFaseD: string;
  tps: CurriculumTpEntry[];
}

interface CpTpManagerPanelProps {
  db: DatabaseState;
  currentUser: UserAccount;
  selectedSubjectId?: string;
  onChangeSubject?: (subjectId: string) => void;
  onSaveSubjectCurriculum: (
    payload: SaveSubjectCurriculumPayload,
    options?: { silent?: boolean },
  ) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
  allowBatchAllSubjects?: boolean;
  onUseTpInModule?: (entry: CurriculumTpEntry, subjectId: string) => void;
}

function makeTpId(): string {
  return `tp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function mergeTpEntries(
  existing: CurriculumTpEntry[],
  incoming: CurriculumTpEntry[],
  mode: 'merge' | 'replace',
): CurriculumTpEntry[] {
  if (mode === 'replace') {
    return incoming.slice(0, 150);
  }
  const seen = new Set(
    existing.map(
      (item) =>
        `${item.tingkat}__${item.semester}__${item.tp.trim().toLowerCase()}`,
    ),
  );
  const merged = [...existing];
  for (const item of incoming) {
    const key = `${item.tingkat}__${item.semester}__${item.tp.trim().toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged.slice(0, 150);
}

export function CpTpManagerPanel({
  db,
  currentUser,
  selectedSubjectId,
  onChangeSubject,
  onSaveSubjectCurriculum,
  onNotify,
  allowBatchAllSubjects = false,
  onUseTpInModule,
}: CpTpManagerPanelProps) {
  const allowedSubjects = useMemo(() => {
    if (currentUser.role === 'guru') {
      const ids = currentUser.subjectIds ?? [];
      return db.subjects.filter((s) => ids.includes(s.id));
    }
    return db.subjects;
  }, [currentUser.role, currentUser.subjectIds, db.subjects]);

  const [activeSubjectId, setActiveSubjectId] = useState<string>(() => {
    if (
      selectedSubjectId &&
      allowedSubjects.some((s) => s.id === selectedSubjectId)
    ) {
      return selectedSubjectId;
    }
    return allowedSubjects[0]?.id ?? '';
  });

  useEffect(() => {
    if (
      selectedSubjectId &&
      allowedSubjects.some((s) => s.id === selectedSubjectId) &&
      selectedSubjectId !== activeSubjectId
    ) {
      setActiveSubjectId(selectedSubjectId);
    } else if (!allowedSubjects.some((s) => s.id === activeSubjectId)) {
      setActiveSubjectId(allowedSubjects[0]?.id ?? '');
    }
  }, [selectedSubjectId, allowedSubjects, activeSubjectId]);

  const activeSubject: Subject | undefined = useMemo(
    () => allowedSubjects.find((s) => s.id === activeSubjectId) ?? allowedSubjects[0],
    [allowedSubjects, activeSubjectId],
  );

  const curMap = db.subjectCurriculums ?? {};
  const latestCurMapRef = useRef(curMap);
  useEffect(() => {
    latestCurMapRef.current = db.subjectCurriculums ?? {};
  }, [db.subjectCurriculums]);

  const activeCurriculum: SubjectCurriculum | undefined = activeSubject
    ? curMap[activeSubject.id]
    : undefined;

  const [cpDraft, setCpDraft] = useState(activeCurriculum?.cpFaseD ?? '');
  const [cpDirty, setCpDirty] = useState(false);
  const [savingCp, setSavingCp] = useState(false);

  // Sync CP textarea when switching subject or receiving cloud update (unless actively editing)
  useEffect(() => {
    setCpDraft(activeCurriculum?.cpFaseD ?? '');
    setCpDirty(false);
  }, [activeSubject?.id, activeCurriculum?.cpFaseD]);

  // Filters
  const [filterTingkat, setFilterTingkat] = useState<'ALL' | '7' | '8' | '9'>('ALL');
  const [filterSemester, setFilterSemester] = useState<'ALL' | 'Ganjil' | 'Genap'>('ALL');
  const [searchTp, setSearchTp] = useState('');

  // AI generation state (single subject)
  const [aiScopeTingkat, setAiScopeTingkat] = useState<'ALL' | '7' | '8' | '9'>('ALL');
  const [aiScopeSemester, setAiScopeSemester] = useState<'ALL' | 'Ganjil' | 'Genap'>('ALL');
  const [aiMergeMode, setAiMergeMode] = useState<'merge' | 'replace'>('merge');
  const [generatingSingle, setGeneratingSingle] = useState(false);
  const [singleAiError, setSingleAiError] = useState<string | null>(null);

  // AI batch generation state (all subjects for Kurikulum)
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchOnlyEmpty, setBatchOnlyEmpty] = useState(true);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
    currentName: string;
    succeeded: number;
    failed: Array<{ nama: string; reason: string }>;
  } | null>(null);

  // Add / Edit TP modal
  const [tpModalOpen, setTpModalOpen] = useState(false);
  const [editingTp, setEditingTp] = useState<CurriculumTpEntry | null>(null);
  const [tpTingkat, setTpTingkat] = useState<'7' | '8' | '9'>('7');
  const [tpSemester, setTpSemester] = useState<'Ganjil' | 'Genap'>(
    db.config.semester,
  );
  const [tpKode, setTpKode] = useState('');
  const [tpMateri, setTpMateri] = useState('');
  const [tpText, setTpText] = useState('');
  const [tpJp, setTpJp] = useState('4 JP');
  const [savingTp, setSavingTp] = useState(false);

  // Delete TP confirmation
  const [deleteTpTarget, setDeleteTpTarget] = useState<CurriculumTpEntry | null>(
    null,
  );

  const subjectStats = useMemo(() => {
    let filledCount = 0;
    let totalTps = 0;
    for (const sub of allowedSubjects) {
      const sc = curMap[sub.id];
      const count = sc?.tps?.length ?? 0;
      if (count > 0 || (sc?.cpFaseD ?? '').trim().length > 0) {
        filledCount += 1;
      }
      totalTps += count;
    }
    return {
      totalSubjects: allowedSubjects.length,
      filledCount,
      emptyCount: Math.max(0, allowedSubjects.length - filledCount),
      totalTps,
    };
  }, [allowedSubjects, curMap]);

  const filteredTps = useMemo(() => {
    const raw = activeCurriculum?.tps ?? [];
    const q = searchTp.trim().toLowerCase();
    return raw
      .filter((item) => {
        if (filterTingkat !== 'ALL' && item.tingkat !== filterTingkat) return false;
        if (filterSemester !== 'ALL' && item.semester !== filterSemester) return false;
        if (q) {
          const hay = `${item.kodeTp} ${item.materi} ${item.tp} ${item.alokasiJp}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.tingkat !== b.tingkat) return a.tingkat.localeCompare(b.tingkat);
        if (a.semester !== b.semester) return a.semester === 'Ganjil' ? -1 : 1;
        return a.kodeTp.localeCompare(b.kodeTp, 'id', { numeric: true });
      });
  }, [activeCurriculum?.tps, filterTingkat, filterSemester, searchTp]);

  const handleSelectSubject = (sid: string) => {
    setActiveSubjectId(sid);
    setSingleAiError(null);
    onChangeSubject?.(sid);
  };

  const handleSaveCpOnly = async () => {
    if (!activeSubject) return;
    setSavingCp(true);
    try {
      await onSaveSubjectCurriculum({
        subjectId: activeSubject.id,
        cpFaseD: cpDraft.trim(),
        tps: activeCurriculum?.tps ?? [],
      });
      setCpDirty(false);
    } finally {
      setSavingCp(false);
    }
  };

  const handleGenerateSingleSubject = async () => {
    if (!activeSubject) return;
    setGeneratingSingle(true);
    setSingleAiError(null);
    try {
      const res = await generateCpTpMasterAi({
        subjectName: activeSubject.nama,
        tingkatFilter: aiScopeTingkat,
        semesterFilter: aiScopeSemester,
        tahunAjaran: db.config.tahunAjaran,
        preferFast: aiScopeTingkat === 'ALL' && aiScopeSemester === 'ALL',
      });

      const incomingTps: CurriculumTpEntry[] = res.tps.map((item) => ({
        id: makeTpId(),
        tingkat: item.tingkat,
        semester: item.semester,
        kodeTp: item.kodeTp,
        materi: item.materi,
        tp: item.tp,
        alokasiJp: item.alokasiJp,
        source: 'ai',
      }));

      const nextCp =
        cpDraft.trim() && aiMergeMode === 'merge'
          ? cpDraft.trim()
          : res.cpFaseD || cpDraft.trim();

      const nextTps = mergeTpEntries(
        activeCurriculum?.tps ?? [],
        incomingTps,
        aiMergeMode,
      );

      await onSaveSubjectCurriculum(
        {
          subjectId: activeSubject.id,
          cpFaseD: nextCp,
          tps: nextTps,
        },
        { silent: true },
      );

      setCpDraft(nextCp);
      setCpDirty(false);
      onNotify?.(
        'success',
        `Database Cloud CP & ${incomingTps.length} TP untuk ${activeSubject.nama} berhasil dibuat AI dan disimpan ke cloud.`,
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengisi CP & TP otomatis dengan AI.';
      setSingleAiError(msg);
      onNotify?.('error', msg);
    } finally {
      setGeneratingSingle(false);
    }
  };

  const handleStartBatchAllSubjects = async () => {
    setBatchModalOpen(false);
    const snapshotMap = latestCurMapRef.current;
    const targets = db.subjects.filter((sub) => {
      if (!batchOnlyEmpty) return true;
      const sc = snapshotMap[sub.id];
      return !sc || (sc.tps.length === 0 && !sc.cpFaseD.trim());
    });

    if (targets.length === 0) {
      onNotify?.(
        'info',
        'Seluruh mata pelajaran sudah memiliki database CP & TP di cloud.',
      );
      return;
    }

    setBatchRunning(true);
    let succeeded = 0;
    const failed: Array<{ nama: string; reason: string }> = [];

    for (let i = 0; i < targets.length; i += 1) {
      const sub = targets[i];
      setBatchProgress({
        done: i,
        total: targets.length,
        currentName: sub.nama,
        succeeded,
        failed: [...failed],
      });
      try {
        const res = await generateCpTpMasterAi({
          subjectName: sub.nama,
          tingkatFilter: 'ALL',
          semesterFilter: 'ALL',
          tahunAjaran: db.config.tahunAjaran,
          preferFast: true,
        });
        const incomingTps: CurriculumTpEntry[] = res.tps.map((item) => ({
          id: makeTpId(),
          tingkat: item.tingkat,
          semester: item.semester,
          kodeTp: item.kodeTp,
          materi: item.materi,
          tp: item.tp,
          alokasiJp: item.alokasiJp,
          source: 'ai',
        }));

        const existingSc = latestCurMapRef.current[sub.id];
        const nextCp = res.cpFaseD || existingSc?.cpFaseD || '';
        const nextTps = mergeTpEntries(
          existingSc?.tps ?? [],
          incomingTps,
          batchOnlyEmpty ? 'replace' : 'merge',
        );

        await onSaveSubjectCurriculum(
          {
            subjectId: sub.id,
            cpFaseD: nextCp,
            tps: nextTps,
          },
          { silent: true },
        );
        succeeded += 1;
      } catch (err) {
        const reason =
          err instanceof Error ? err.message : 'Gagal menghubungi layanan AI/Cloud.';
        failed.push({ nama: sub.nama, reason });
      }
      if (i < targets.length - 1) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    setBatchProgress({
      done: targets.length,
      total: targets.length,
      currentName: 'Selesai',
      succeeded,
      failed,
    });
    setBatchRunning(false);

    if (failed.length === 0) {
      onNotify?.(
        'success',
        `Database Cloud CP & TP untuk ${succeeded} mata pelajaran berhasil diisi otomatis oleh AI.`,
      );
    } else if (succeeded === 0) {
      onNotify?.(
        'error',
        `Pengisian otomatis gagal untuk ${failed.length} mapel: ${failed[0].reason}`,
      );
    } else {
      onNotify?.(
        'info',
        `${succeeded} mapel berhasil diisi; ${failed.length} mapel gagal (${failed.map((f) => f.nama).join(', ')}).`,
      );
    }
  };

  const openAddTpModal = () => {
    setEditingTp(null);
    const defaultT = filterTingkat !== 'ALL' ? filterTingkat : '7';
    const defaultS = filterSemester !== 'ALL' ? filterSemester : db.config.semester;
    const countForScope =
      (activeCurriculum?.tps ?? []).filter(
        (t) => t.tingkat === defaultT && t.semester === defaultS,
      ).length + 1;
    setTpTingkat(defaultT);
    setTpSemester(defaultS);
    setTpKode(`${defaultT}.${defaultS === 'Ganjil' ? 1 : 2}.${countForScope}`);
    setTpMateri('');
    setTpText('');
    setTpJp('4 JP');
    setTpModalOpen(true);
  };

  const openEditTpModal = (entry: CurriculumTpEntry) => {
    setEditingTp(entry);
    setTpTingkat(entry.tingkat);
    setTpSemester(entry.semester);
    setTpKode(entry.kodeTp);
    setTpMateri(entry.materi);
    setTpText(entry.tp);
    setTpJp(entry.alokasiJp || '4 JP');
    setTpModalOpen(true);
  };

  const handleSaveTpModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubject) return;
    if (!tpMateri.trim() || !tpText.trim()) {
      onNotify?.('error', 'Materi Pokok dan Rumusan TP wajib diisi.');
      return;
    }

    setSavingTp(true);
    try {
      const existingList = activeCurriculum?.tps ?? [];
      const nextEntry: CurriculumTpEntry = {
        id: editingTp?.id ?? makeTpId(),
        tingkat: tpTingkat,
        semester: tpSemester,
        kodeTp:
          tpKode.trim() ||
          `${tpTingkat}.${tpSemester === 'Ganjil' ? 1 : 2}.${existingList.length + 1}`,
        materi: tpMateri.trim().slice(0, 220),
        tp: tpText.trim().slice(0, 380),
        alokasiJp: tpJp.trim().slice(0, 40) || '4 JP',
        source: editingTp ? editingTp.source : 'manual',
      };

      const nextTps = editingTp
        ? existingList.map((t) => (t.id === editingTp.id ? nextEntry : t))
        : [...existingList, nextEntry];

      await onSaveSubjectCurriculum(
        {
          subjectId: activeSubject.id,
          cpFaseD: cpDraft.trim() || activeCurriculum?.cpFaseD || '',
          tps: nextTps,
        },
        { silent: true },
      );
      setTpModalOpen(false);
      onNotify?.(
        'success',
        editingTp
          ? 'Tujuan Pembelajaran berhasil diperbarui di cloud.'
          : 'Tujuan Pembelajaran baru ditambahkan ke database cloud.',
      );
    } finally {
      setSavingTp(false);
    }
  };

  const handleConfirmDeleteTp = async () => {
    if (!activeSubject || !deleteTpTarget) return;
    try {
      const nextTps = (activeCurriculum?.tps ?? []).filter(
        (t) => t.id !== deleteTpTarget.id,
      );
      await onSaveSubjectCurriculum(
        {
          subjectId: activeSubject.id,
          cpFaseD: cpDraft.trim() || activeCurriculum?.cpFaseD || '',
          tps: nextTps,
        },
        { silent: true },
      );
      setDeleteTpTarget(null);
      onNotify?.('success', 'TP dihapus dari database cloud.');
    } catch {
      setDeleteTpTarget(null);
    }
  };

  if (allowedSubjects.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <Cloud className="w-8 h-8 text-slate-400 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-800">
          Belum Ada Mata Pelajaran yang Tersedia
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Tambahkan mata pelajaran terlebih dahulu di Master Data → Mata Pelajaran &amp; Guru.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Cloud Summary & Kurikulum Batch Auto-Fill Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-cyan-700 via-teal-700 to-emerald-700 text-white p-4 sm:p-6 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 w-48 h-48 rounded-full bg-white/10 blur-2xl"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-100">
              <Cloud className="w-4 h-4" />
              <span>Database Cloud CP &amp; TP Fase D · Sinkron Real-Time</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white">
              Master Capaian Pembelajaran (CP) &amp; Tujuan Pembelajaran (TP)
            </h2>
            <p className="text-xs sm:text-sm text-teal-50">
              Tersedia langsung untuk seluruh akun guru di Jurnal Harian, Generator Modul Ajar, dan komponen Input Nilai ({subjectStats.filledCount}/{subjectStats.totalSubjects} mapel terisi · {subjectStats.totalTps} TP tersimpan).
            </p>
          </div>

          {allowBatchAllSubjects && currentUser.role === 'kurikulum' && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={batchRunning || generatingSingle}
                onClick={() => setBatchModalOpen(true)}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-teal-900 bg-amber-300 hover:bg-amber-200 disabled:opacity-60 rounded-xl shadow-xs transition-colors whitespace-nowrap"
              >
                {batchRunning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {batchRunning
                    ? `Mengisi (${batchProgress?.done ?? 0}/${batchProgress?.total ?? 0})...`
                    : 'Isi Otomatis Semua Mapel (AI)'}
                </span>
              </button>
            </div>
          )}
        </div>

        {batchProgress && (
          <div className="relative mt-4 bg-white/15 border border-white/25 rounded-xl p-3 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-white">
                {batchRunning
                  ? `Sedang menyusun CP & TP: ${batchProgress.currentName}...`
                  : `Proses batch selesai: ${batchProgress.succeeded} mapel berhasil diisi${batchProgress.failed.length > 0 ? `, ${batchProgress.failed.length} gagal` : ''}.`}
              </span>
              <span className="font-mono font-semibold tabular-nums text-cyan-100">
                {batchProgress.done}/{batchProgress.total} Mapel
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full bg-amber-300 transition-all duration-300"
                style={{
                  width: `${
                    batchProgress.total > 0
                      ? Math.round((batchProgress.done / batchProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            {batchProgress.failed.length > 0 && (
              <div className="bg-rose-950/50 border border-rose-300/40 rounded-lg p-2.5 text-[11px] text-rose-100 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Rincian mapel gagal:</span>
                </p>
                <ul className="list-disc pl-4 space-y-0.5 max-h-24 overflow-y-auto">
                  {batchProgress.failed.map((f, idx) => (
                    <li key={`${f.nama}-${idx}`}>
                      <strong>{f.nama}:</strong> {f.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subject Switcher Pills + Dropdown */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-700">
              Pilih Mata Pelajaran ({allowedSubjects.length} Mapel)
            </p>
            <p className="text-[11px] text-slate-500">
              Klik salah satu mata pelajaran untuk melihat, meng-generate AI, atau mengelola daftar CP &amp; TP-nya.
            </p>
          </div>
          <select
            value={activeSubject?.id ?? ''}
            onChange={(e) => handleSelectSubject(e.target.value)}
            className="w-full sm:w-72 min-h-[42px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            {allowedSubjects.map((sub) => {
              const count = curMap[sub.id]?.tps?.length ?? 0;
              return (
                <option key={sub.id} value={sub.id}>
                  {sub.nama} ({count} TP)
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {allowedSubjects.map((sub) => {
            const count = curMap[sub.id]?.tps?.length ?? 0;
            const hasCp = Boolean((curMap[sub.id]?.cpFaseD ?? '').trim());
            const isActive = sub.id === activeSubject?.id;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => handleSelectSubject(sub.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  isActive
                    ? 'bg-teal-700 text-white border-teal-700 shadow-2xs'
                    : count > 0 || hasCp
                      ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{sub.kode || sub.nama.slice(0, 4)}</span>
                <span className="font-normal opacity-90 truncate max-w-[140px]">
                  {sub.nama}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : count > 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {activeSubject && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Column: CP Fase D + Single Subject AI Auto-Fill */}
          <div className="xl:col-span-5 space-y-4">
            {/* AI Generator Card for Selected Subject */}
            <section className="bg-white border border-indigo-200/90 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-4 py-3.5 bg-gradient-to-r from-indigo-50 to-violet-50 border-b border-indigo-100 flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-indigo-700 shrink-0" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Pengisian Otomatis AI — {activeSubject.nama}
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    Susun CP Umum Fase D &amp; daftar TP terstruktur sesuai Kurikulum Merdeka BSKAP terbaru.
                  </p>
                </div>
              </div>

              <div className="p-4 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Cakupan Kelas
                    </label>
                    <select
                      value={aiScopeTingkat}
                      onChange={(e) =>
                        setAiScopeTingkat(
                          e.target.value as 'ALL' | '7' | '8' | '9',
                        )
                      }
                      className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="ALL">Semua Kelas (7, 8, 9)</option>
                      <option value="7">Kelas VII saja</option>
                      <option value="8">Kelas VIII saja</option>
                      <option value="9">Kelas IX saja</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Cakupan Semester
                    </label>
                    <select
                      value={aiScopeSemester}
                      onChange={(e) =>
                        setAiScopeSemester(
                          e.target.value as 'ALL' | 'Ganjil' | 'Genap',
                        )
                      }
                      className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="ALL">Ganjil &amp; Genap</option>
                      <option value="Ganjil">Semester Ganjil saja</option>
                      <option value="Genap">Semester Genap saja</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Mode Penyimpanan TP
                  </label>
                  <select
                    value={aiMergeMode}
                    onChange={(e) =>
                      setAiMergeMode(e.target.value as 'merge' | 'replace')
                    }
                    className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="merge">
                      Gabungkan dengan TP yang sudah ada (tanpa duplikat)
                    </option>
                    <option value="replace">
                      Ganti seluruh daftar TP mapel ini dengan hasil AI baru
                    </option>
                  </select>
                </div>

                {singleAiError && (
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800 flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <p className="leading-relaxed break-words">{singleAiError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSingleAiError(null)}
                      className="p-0.5 text-rose-500 hover:text-rose-700 shrink-0"
                      aria-label="Tutup pesan error"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={generatingSingle || batchRunning}
                  onClick={handleGenerateSingleSubject}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-60 rounded-xl shadow-xs transition-colors"
                >
                  {generatingSingle ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {generatingSingle
                      ? 'Menyusun CP & TP Fase D...'
                      : `Isi CP & TP ${activeSubject.nama} (AI)`}
                  </span>
                </button>
              </div>
            </section>

            {/* CP Umum Fase D Editor Card */}
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpenCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Capaian Pembelajaran (CP) Fase D
                  </h3>
                </div>
                {activeCurriculum?.updatedByNama && (
                  <span className="text-[11px] text-slate-500">
                    Oleh {activeCurriculum.updatedByNama}
                  </span>
                )}
              </div>

              <div className="p-4 space-y-3">
                <textarea
                  rows={9}
                  value={cpDraft}
                  maxLength={4000}
                  onChange={(e) => {
                    setCpDraft(e.target.value);
                    setCpDirty(true);
                  }}
                  placeholder={`Tuliskan ringkasan Capaian Pembelajaran (CP) Fase D SMP untuk mata pelajaran ${activeSubject.nama}, atau klik tombol AI di atas untuk mengisi otomatis...`}
                  className="w-full px-3 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600 leading-relaxed"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 font-mono">
                    {cpDraft.length}/4000 karakter
                  </span>
                  <button
                    type="button"
                    disabled={savingCp || !cpDirty}
                    onClick={handleSaveCpOnly}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-xl transition-colors"
                  >
                    {savingCp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : cpDirty ? (
                      <Save className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {savingCp
                        ? 'Menyimpan...'
                        : cpDirty
                          ? 'Simpan Perubahan CP'
                          : 'Tersimpan'}
                    </span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Structured TP Master List + CRUD */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-4 sm:px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Daftar Tujuan Pembelajaran (TP) — {activeSubject.nama}
                </h3>
                <p className="text-xs text-slate-500">
                  Menampilkan {filteredTps.length} dari{' '}
                  {activeCurriculum?.tps?.length ?? 0} TP tersimpan di cloud.
                </p>
              </div>
              <button
                type="button"
                onClick={openAddTpModal}
                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl shadow-2xs transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah TP Manual</span>
              </button>
            </div>

            {/* Filter Bar */}
            <div className="px-4 sm:px-5 py-3 bg-white border-b border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={filterTingkat}
                onChange={(e) =>
                  setFilterTingkat(e.target.value as 'ALL' | '7' | '8' | '9')
                }
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="ALL">Semua Kelas (7, 8, 9)</option>
                <option value="7">Kelas VII</option>
                <option value="8">Kelas VIII</option>
                <option value="9">Kelas IX</option>
              </select>

              <select
                value={filterSemester}
                onChange={(e) =>
                  setFilterSemester(
                    e.target.value as 'ALL' | 'Ganjil' | 'Genap',
                  )
                }
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="ALL">Semua Semester</option>
                <option value="Ganjil">Semester Ganjil</option>
                <option value="Genap">Semester Genap</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTp}
                  onChange={(e) => setSearchTp(e.target.value)}
                  placeholder="Cari kode / materi / TP..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            {filteredTps.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Layers className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  Belum Ada Data TP pada Filter Ini
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Klik tombol &ldquo;Isi CP &amp; TP {activeSubject.nama} (AI)&rdquo; di panel sebelah kiri atau tambahkan TP secara manual.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
                {filteredTps.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md font-mono font-bold bg-slate-100 text-slate-800 border border-slate-200">
                          {entry.kodeTp}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md font-semibold border ${
                            entry.tingkat === '7'
                              ? 'bg-sky-50 text-sky-800 border-sky-200'
                              : entry.tingkat === '8'
                                ? 'bg-violet-50 text-violet-800 border-violet-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          Kelas {entry.tingkat}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md font-medium border ${
                            entry.semester === 'Ganjil'
                              ? 'bg-teal-50 text-teal-800 border-teal-200'
                              : 'bg-cyan-50 text-cyan-800 border-cyan-200'
                          }`}
                        >
                          {entry.semester}
                        </span>
                        <span className="px-2 py-0.5 rounded-md font-mono bg-slate-50 text-slate-600 border border-slate-200">
                          {entry.alokasiJp}
                        </span>
                        <span className="text-slate-400">
                          {entry.source === 'ai'
                            ? '· AI'
                            : entry.source === 'modul_ajar'
                              ? '· Modul Ajar'
                              : '· Manual'}
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm font-semibold text-slate-900">
                        {entry.materi}
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {entry.tp}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onUseTpInModule && (
                        <button
                          type="button"
                          onClick={() => onUseTpInModule(entry, activeSubject.id)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Pakai di Modul
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditTpModal(entry)}
                        className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors"
                        title="Edit TP"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTpTarget(entry)}
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Hapus TP"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Single TP Modal */}
      <Modal
        open={tpModalOpen}
        onClose={() => setTpModalOpen(false)}
        title={
          editingTp
            ? 'Edit Tujuan Pembelajaran (TP)'
            : 'Tambah Tujuan Pembelajaran Baru'
        }
        subtitle={activeSubject ? `Mata Pelajaran: ${activeSubject.nama}` : ''}
      >
        <form onSubmit={handleSaveTpModal} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kelas (Fase D)
              </label>
              <select
                value={tpTingkat}
                onChange={(e) => setTpTingkat(e.target.value as '7' | '8' | '9')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="7">Kelas VII</option>
                <option value="8">Kelas VIII</option>
                <option value="9">Kelas IX</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Semester
              </label>
              <select
                value={tpSemester}
                onChange={(e) =>
                  setTpSemester(e.target.value as 'Ganjil' | 'Genap')
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kode TP
              </label>
              <input
                type="text"
                value={tpKode}
                onChange={(e) => setTpKode(e.target.value)}
                placeholder="Contoh: 7.1.1"
                maxLength={30}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lingkup Materi / Topik Pokok <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={tpMateri}
                onChange={(e) => setTpMateri(e.target.value)}
                maxLength={220}
                placeholder="Contoh: Bilangan Bulat dan Operasi Hitungnya"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alokasi Waktu
              </label>
              <input
                type="text"
                value={tpJp}
                onChange={(e) => setTpJp(e.target.value)}
                maxLength={40}
                placeholder="Contoh: 6 JP"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Rumusan Tujuan Pembelajaran (TP) <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={tpText}
              onChange={(e) => setTpText(e.target.value)}
              maxLength={380}
              placeholder="Contoh: Peserta didik mampu memahami, membandingkan, dan menyelesaikan operasi hitung bilangan bulat dalam konteks kehidupan sehari-hari."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setTpModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingTp}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {savingTp && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingTp ? 'Simpan Perubahan' : 'Simpan TP ke Cloud'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Batch Generate All Subjects Modal */}
      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title="Isi Otomatis Database Cloud CP & TP (AI)"
        subtitle={`Menyusun CP Umum Fase D & 24–30 TP lengkap (Kelas VII–IX, Ganjil–Genap) per mata pelajaran`}
      >
        <div className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 space-y-1.5">
            <p>
              Total mata pelajaran terdaftar: <strong>{db.subjects.length} mapel</strong>
            </p>
            <p>
              Belum memiliki CP/TP: <strong>{subjectStats.emptyCount} mapel</strong>
            </p>
          </div>

          <div className="space-y-2">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="radio"
                name="batchMode"
                checked={batchOnlyEmpty}
                onChange={() => setBatchOnlyEmpty(true)}
                className="mt-0.5 text-teal-700 focus:ring-teal-600"
              />
              <span className="text-xs text-slate-700">
                <strong className="block text-slate-900">
                  Hanya Mapel yang Belum Terisi ({subjectStats.emptyCount} mapel) — Disarankan
                </strong>
                Menjaga CP/TP yang sudah Anda edit agar tidak tertimpa, hanya mengisi mapel yang masih kosong.
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="radio"
                name="batchMode"
                checked={!batchOnlyEmpty}
                onChange={() => setBatchOnlyEmpty(false)}
                className="mt-0.5 text-teal-700 focus:ring-teal-600"
              />
              <span className="text-xs text-slate-700">
                <strong className="block text-slate-900">
                  Lengkapi Seluruh {db.subjects.length} Mapel
                </strong>
                Memperbarui CP Fase D dan menggabungkan TP baru AI tanpa menghapus TP unik yang sudah ada.
              </span>
            </label>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setBatchModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleStartBatchAllSubjects}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 rounded-lg"
            >
              <Sparkles className="w-4 h-4" />
              <span>Mulai Pengisian Otomatis</span>
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTpTarget)}
        title="Hapus Tujuan Pembelajaran?"
        message={`Hapus TP "${deleteTpTarget?.kodeTp ?? ''} — ${deleteTpTarget?.materi ?? ''}" dari database cloud?`}
        confirmLabel="Hapus TP"
        danger
        onCancel={() => setDeleteTpTarget(null)}
        onConfirm={handleConfirmDeleteTp}
      />
    </div>
  );
}
