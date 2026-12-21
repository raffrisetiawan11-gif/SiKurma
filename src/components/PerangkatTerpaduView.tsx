import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BookOpen,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ImagePlus,
  Layers,
  Loader2,
  Palette,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CoverAccentColor,
  CoverLayoutTheme,
  DatabaseState,
  KktpMethodType,
  RoleMode,
  SemesterWeekConfig,
  Subject,
  TeacherCoverConfig,
  UserAccount,
} from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from '../utils/calculations.ts';
import {
  COVER_ACCENT_PALETTES,
  COVER_IMAGE_PRESETS,
  COVER_THEME_OPTIONS,
  buildDefaultKktpIntervals,
  compressCoverImageFile,
} from '../utils/cpAtpKktpData.ts';
import {
  autoDistributeUnifiedPromesWeeks,
  balanceSemesterItemsJpToTarget,
  buildFreshUnifiedDraft,
  buildUnifiedArchiveList,
  buildUnifiedDraftFromSources,
  type UnifiedArchiveEntry,
  type UnifiedPerangkatDraft,
  type UnifiedTpItem,
} from '../utils/perangkatTerpaduData.ts';
import {
  exportPerangkatTerpaduDocx,
  exportPerangkatTerpaduExcel,
  exportPerangkatTerpaduPdf,
  type PerangkatTerpaduExportMode,
} from '../utils/perangkatTerpaduExport.ts';
import {
  computeSemesterWeekStats,
  getItemScheduledJp,
  getSemesterWeekColumns,
} from '../utils/protaPromesData.ts';
import {
  buildMasterTeacherOptions,
  findMasterTeacherByName,
  inferUserNip,
  normalizeNipValue,
  normalizeTeacherName,
} from '../utils/teacherDirectory.ts';
import {
  canUserAccessSubject,
  getAllowedSubjectsForUser,
} from '../utils/teachingAssignments.ts';
import { KopSuratHeader } from './KopSuratHeader.tsx';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { TeacherCoverSheet } from './TeacherCoverSheet.tsx';
import { ConfirmDialog } from './UiPrimitives.tsx';

interface PerangkatTerpaduViewProps {
  db: DatabaseState;
  roleMode: RoleMode;
  currentUser: UserAccount;
  selectedSubjectId: string;
  onChangeSubject: (subjectId: string) => void;
  onSaveUnified: (
    draft: UnifiedPerangkatDraft,
  ) => Promise<{ protaPlanId: string; cpPlanId: string }>;
  onDeleteUnified: (entry: { protaPlanId?: string; cpPlanId?: string }) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type WorkflowTab =
  | 'cover'
  | 'cp_atp'
  | 'pekan'
  | 'prota'
  | 'promes'
  | 'kktp'
  | 'arsip';

function newTpId(tingkat: string, semester: 'Ganjil' | 'Genap'): string {
  const code = semester === 'Ganjil' ? '1' : '2';
  return `tp_${tingkat}_${code}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
}

export function PerangkatTerpaduView({
  db,
  roleMode,
  currentUser,
  selectedSubjectId,
  onChangeSubject,
  onSaveUnified,
  onDeleteUnified,
  onNotify,
}: PerangkatTerpaduViewProps) {
  const assignedSubjects = useMemo(
    () => getAllowedSubjectsForUser(currentUser, db.subjects),
    [currentUser, db.subjects],
  );
  const allSubjects = db.subjects;
  const assignedIdSet = useMemo(
    () => new Set(assignedSubjects.map((s) => s.id)),
    [assignedSubjects],
  );
  const otherSubjects = useMemo(
    () => allSubjects.filter((s) => !assignedIdSet.has(s.id)),
    [allSubjects, assignedIdSet],
  );

  const activeSubject: Subject | undefined = useMemo(() => {
    const picked = allSubjects.find((s) => s.id === selectedSubjectId);
    if (picked) return picked;
    return assignedSubjects[0] ?? allSubjects[0];
  }, [allSubjects, assignedSubjects, selectedSubjectId]);

  const masterTeachers = useMemo(
    () => buildMasterTeacherOptions(db),
    [db],
  );

  const [tingkat, setTingkat] = useState<'7' | '8' | '9'>('7');
  const [activeTab, setActiveTab] = useState<WorkflowTab>('cp_atp');
  const [promesSemester, setPromesSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [protaFilter, setProtaFilter] = useState<'Semua' | 'Ganjil' | 'Genap'>('Semua');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewMode, setPreviewMode] = useState<PerangkatTerpaduExportMode>('all');
  const [deleteTarget, setDeleteTarget] = useState<UnifiedArchiveEntry | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const resolveDefaultTeacherForSubject = (subj?: Subject) => {
    const fromSubjectNama = normalizeTeacherName(subj?.guruPengampu ?? '');
    const fromSubjectNip = normalizeNipValue(subj?.nipGuru ?? '');
    if (fromSubjectNama) {
      return {
        guruNama: fromSubjectNama,
        guruNip:
          fromSubjectNip ||
          findMasterTeacherByName(db, fromSubjectNama)?.nip ||
          inferUserNip(currentUser, db),
      };
    }
    return {
      guruNama: currentUser.nama || '',
      guruNip: inferUserNip(currentUser, db),
    };
  };

  const [draft, setDraft] = useState<UnifiedPerangkatDraft | null>(() => {
    if (!activeSubject) return null;
    const t = resolveDefaultTeacherForSubject(activeSubject);
    return buildFreshUnifiedDraft({
      subject: activeSubject,
      tingkat: '7',
      config: db.config,
      guruNama: t.guruNama,
      guruNip: t.guruNip,
      timetableLoads: db.timetable?.loads,
    });
  });

  // Auto-load & merge matching cloud plans when subject or tingkat changes (if user hasn't edited unsaved changes or key changed)
  const loadedKeyRef = useRef<string>('');
  useEffect(() => {
    if (!activeSubject) return;
    const targetKey = `${activeSubject.id}__${tingkat}__${db.config.tahunAjaran}`;
    if (loadedKeyRef.current === targetKey) return;
    loadedKeyRef.current = targetKey;

    const protaCandidates = (db.protaPromesPlans ?? []).filter(
      (p) =>
        p.subjectId === activeSubject.id &&
        p.tingkat === tingkat &&
        p.tahunAjaran === db.config.tahunAjaran,
    );
    const cpCandidates = (db.cpAtpKktpPlans ?? []).filter(
      (p) =>
        p.subjectId === activeSubject.id &&
        p.tingkat === tingkat &&
        p.tahunAjaran === db.config.tahunAjaran,
    );

    const pickBest = <T extends { guruUid: string; updatedAt: string }>(list: T[]): T | null => {
      if (list.length === 0) return null;
      const mine = list.filter((x) => x.guruUid === currentUser.id);
      const pool = mine.length > 0 ? mine : list;
      return [...pool].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
    };

    const protaMatch = pickBest(protaCandidates);
    const cpMatch = pickBest(cpCandidates);
    const defT = resolveDefaultTeacherForSubject(activeSubject);

    setDraft(
      buildUnifiedDraftFromSources({
        subject: activeSubject,
        tingkat,
        config: db.config,
        guruNama: defT.guruNama,
        guruNip: defT.guruNip,
        protaPlan: protaMatch,
        cpPlan: cpMatch,
        timetableLoads: db.timetable?.loads,
      }),
    );
    setIsDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubject?.id, tingkat, db.config.tahunAjaran]);

  // Unified Archive List
  const archiveEntries = useMemo(() => {
    const isAdminView = roleMode === 'kurikulum' && currentUser.role === 'kurikulum';
    const protaList = (db.protaPromesPlans ?? []).filter((p) => {
      if (isAdminView) return true;
      return p.guruUid === currentUser.id || canUserAccessSubject(currentUser, p.subjectId);
    });
    const cpList = (db.cpAtpKktpPlans ?? []).filter((p) => {
      if (isAdminView) return true;
      return p.guruUid === currentUser.id || canUserAccessSubject(currentUser, p.subjectId);
    });
    return buildUnifiedArchiveList(protaList, cpList);
  }, [db.protaPromesPlans, db.cpAtpKktpPlans, roleMode, currentUser]);

  // Live Synchronized Stats
  const ganjilStats = useMemo(
    () => (draft ? computeSemesterWeekStats(draft.ganjilConfig) : null),
    [draft?.ganjilConfig],
  );
  const genapStats = useMemo(
    () => (draft ? computeSemesterWeekStats(draft.genapConfig) : null),
    [draft?.genapConfig],
  );

  const ganjilItems = useMemo(
    () => (draft ? draft.items.filter((i) => i.semester === 'Ganjil') : []),
    [draft?.items],
  );
  const genapItems = useMemo(
    () => (draft ? draft.items.filter((i) => i.semester === 'Genap') : []),
    [draft?.items],
  );

  const ganjilAssignedJp = useMemo(
    () => ganjilItems.reduce((a, b) => a + b.alokasiJp, 0),
    [ganjilItems],
  );
  const genapAssignedJp = useMemo(
    () => genapItems.reduce((a, b) => a + b.alokasiJp, 0),
    [genapItems],
  );
  const ganjilPromesJp = useMemo(() => {
    if (!draft) return 0;
    return ganjilItems.reduce((acc, it) => acc + getItemScheduledJp(it, draft.ganjilConfig), 0);
  }, [draft, ganjilItems]);
  const genapPromesJp = useMemo(() => {
    if (!draft) return 0;
    return genapItems.reduce((acc, it) => acc + getItemScheduledJp(it, draft.genapConfig), 0);
  }, [draft, genapItems]);

  const ganjilWeekCols = useMemo(
    () => (draft ? getSemesterWeekColumns(draft.ganjilConfig) : []),
    [draft?.ganjilConfig],
  );
  const genapWeekCols = useMemo(
    () => (draft ? getSemesterWeekColumns(draft.genapConfig) : []),
    [draft?.genapConfig],
  );

  const updateDraft = (updater: (prev: UnifiedPerangkatDraft) => UnifiedPerangkatDraft) => {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setIsDirty(true);
  };

  const updateTpItem = (itemId: string, patch: Partial<UnifiedTpItem>) => {
    updateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    }));
  };

  const handleAddTpItem = (semester: 'Ganjil' | 'Genap' = 'Ganjil') => {
    if (!draft) return;
    const semCount = draft.items.filter((i) => i.semester === semester).length + 1;
    const semCode = semester === 'Ganjil' ? '1' : '2';
    const nextEl = draft.cpElemen[0]?.nama || 'Pemahaman Konsep';
    const newItem: UnifiedTpItem = {
      id: newTpId(draft.tingkat, semester),
      semester,
      kodeTp: `TP.${draft.tingkat}.${semCode}.${semCount}`,
      elemenCp: nextEl,
      materiPokok: `Materi Pembelajaran ${semCount}`,
      tujuanPembelajaran: 'Peserta didik mampu memahami dan menerapkan konsep inti secara mandiri.',
      alokasiJp: 4,
      profilLulusan: 'Penalaran Kritis, Kemandirian',
      weekAllocations: {},
      kktpIndikator: 'Peserta didik mampu menjelaskan dan mempraktikkan konsep sesuai kriteria minimal Baik.',
      rubrikPerluBimbingan: 'Belum mampu memahami konsep dasar tanpa bimbingan penuh.',
      rubrikCukup: 'Mampu menyebutkan konsep dasar namun penerapan belum konsisten.',
      rubrikBaik: 'Mampu menerapkan konsep dengan tepat pada sebagian besar tugas/soal.',
      rubrikSangatBaik: 'Mampu menganalisis dan menerapkan konsep secara kritis, runtut, dan mandiri.',
    };
    updateDraft((prev) => ({ ...prev, items: [...prev.items, newItem] }));
  };

  const handleMoveTpItem = (index: number, direction: -1 | 1) => {
    updateDraft((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.items.length) return prev;
      const next = [...prev.items];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, items: next };
    });
  };

  const handleDeleteTpItem = (id: string) => {
    updateDraft((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== id),
    }));
  };

  const handleToggleNonEffectiveWeek = (
    semester: 'Ganjil' | 'Genap',
    monthIndex: number,
    weekNum: number,
  ) => {
    const key = semester === 'Ganjil' ? 'ganjilConfig' : 'genapConfig';
    updateDraft((prev) => {
      const semCfg = prev[key];
      const nextMonths = semCfg.months.map((m) => {
        if (m.monthIndex !== monthIndex) return m;
        const exists = m.nonEffectiveWeeks.includes(weekNum);
        const nextNonEff = exists
          ? m.nonEffectiveWeeks.filter((w) => w !== weekNum)
          : [...m.nonEffectiveWeeks, weekNum].sort((a, b) => a - b);
        const nextReasons = { ...(m.nonEffectiveReasons ?? {}) };
        if (!exists && !nextReasons[String(weekNum)]) {
          nextReasons[String(weekNum)] = 'Libur / Kegiatan Sekolah';
        }
        return { ...m, nonEffectiveWeeks: nextNonEff, nonEffectiveReasons: nextReasons };
      });
      return { ...prev, [key]: { ...semCfg, months: nextMonths } };
    });
  };

  const handleUpdateWeekReason = (
    semester: 'Ganjil' | 'Genap',
    monthIndex: number,
    weekNum: number,
    reason: string,
  ) => {
    const key = semester === 'Ganjil' ? 'ganjilConfig' : 'genapConfig';
    updateDraft((prev) => {
      const semCfg = prev[key];
      const nextMonths = semCfg.months.map((m) => {
        if (m.monthIndex !== monthIndex) return m;
        return {
          ...m,
          nonEffectiveReasons: {
            ...(m.nonEffectiveReasons ?? {}),
            [String(weekNum)]: reason,
          },
        };
      });
      return { ...prev, [key]: { ...semCfg, months: nextMonths } };
    });
  };

  const handleUpdatePromesCell = (itemId: string, weekKey: string, rawVal: string) => {
    const num = Math.max(0, Math.min(16, Math.round(Number(rawVal) || 0)));
    updateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id !== itemId) return it;
        const nextAlloc = { ...it.weekAllocations };
        if (num <= 0) {
          delete nextAlloc[weekKey];
        } else {
          nextAlloc[weekKey] = num;
        }
        return { ...it, weekAllocations: nextAlloc };
      }),
    }));
  };

  const handleSyncAllToPromes = (balanceJpFirst = false) => {
    if (!draft || !ganjilStats || !genapStats) return;
    updateDraft((prev) => {
      let nextItems = prev.items;
      if (balanceJpFirst) {
        nextItems = balanceSemesterItemsJpToTarget(nextItems, 'Ganjil', ganjilStats.usableJp);
        nextItems = balanceSemesterItemsJpToTarget(nextItems, 'Genap', genapStats.usableJp);
      }
      nextItems = autoDistributeUnifiedPromesWeeks(nextItems, prev.ganjilConfig, 'Ganjil');
      nextItems = autoDistributeUnifiedPromesWeeks(nextItems, prev.genapConfig, 'Genap');
      return { ...prev, items: nextItems };
    });
    onNotify(
      'success',
      balanceJpFirst
        ? 'JP ATP/Prota disesuaikan dengan Pekan Efektif dan didistribusikan otomatis ke Promes!'
        : 'Seluruh JP ATP/Prota berhasil disinkronkan otomatis ke pekan efektif Promes.',
    );
  };

  const handleResetDefault = () => {
    if (!activeSubject) return;
    const defT = resolveDefaultTeacherForSubject(activeSubject);
    const fresh = buildFreshUnifiedDraft({
      subject: activeSubject,
      tingkat,
      config: db.config,
      guruNama: defT.guruNama,
      guruNip: defT.guruNip,
      timetableLoads: db.timetable?.loads,
    });
    setDraft((prev) => ({
      ...fresh,
      protaPlanId: prev?.protaPlanId,
      cpPlanId: prev?.cpPlanId,
    }));
    setIsDirty(true);
    onNotify(
      'info',
      `Template default Kurikulum Merdeka ${activeSubject.nama} Kelas ${tingkat} dimuat & disinkronkan.`,
    );
  };

  const handleSaveCloud = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const result = await onSaveUnified(draft);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              protaPlanId: result.protaPlanId,
              cpPlanId: result.cpPlanId,
            }
          : prev,
      );
      setIsDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const handleLoadArchive = (entry: UnifiedArchiveEntry) => {
    const subj = allSubjects.find((s) => s.id === entry.subjectId) ?? activeSubject;
    if (!subj) return;
    loadedKeyRef.current = `${subj.id}__${entry.tingkat}__${entry.tahunAjaran}`;
    onChangeSubject(subj.id);
    setTingkat(entry.tingkat);
    const defT = resolveDefaultTeacherForSubject(subj);
    setDraft(
      buildUnifiedDraftFromSources({
        subject: subj,
        tingkat: entry.tingkat,
        config: db.config,
        guruNama: entry.guruNama || defT.guruNama,
        guruNip: entry.guruNip || defT.guruNip,
        protaPlan: entry.protaPlan,
        cpPlan: entry.cpPlan,
        timetableLoads: db.timetable?.loads,
      }),
    );
    setIsDirty(false);
    setActiveTab('cp_atp');
    onNotify(
      'success',
      `Perangkat ${entry.subjectNama} Kelas ${entry.tingkat} berhasil dimuat & disinkronkan.`,
    );
  };

  const handleExportPdf = async (mode: PerangkatTerpaduExportMode) => {
    if (!draft) return;
    setExporting(`pdf_${mode}`);
    try {
      await exportPerangkatTerpaduPdf(draft, db.config, mode);
      onNotify('success', 'Dokumen PDF berhasil dibuat dan diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat file PDF.');
    } finally {
      setExporting(null);
    }
  };

  const handleExportDocx = async () => {
    if (!draft) return;
    setExporting('docx');
    try {
      await exportPerangkatTerpaduDocx(draft, db.config);
      onNotify('success', 'Dokumen Word (.docx) lengkap berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat file Word.');
    } finally {
      setExporting(null);
    }
  };

  const handleExportExcel = () => {
    if (!draft) return;
    setExporting('xlsx');
    try {
      exportPerangkatTerpaduExcel(draft, db.config);
      onNotify('success', 'Workbook Excel (.xlsx) 5 sheet berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat file Excel.');
    } finally {
      setExporting(null);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    try {
      const dataUrl = await compressCoverImageFile(file);
      updateDraft((prev) => ({
        ...prev,
        cover: { ...prev.cover, imageKey: 'custom', customImageDataUrl: dataUrl },
      }));
      onNotify('success', 'Gambar cover kustom berhasil diunggah & dikompresi.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengunggah gambar cover.');
    } finally {
      setUploadingCover(false);
    }
  };

  if (!draft || !activeSubject || !ganjilStats || !genapStats) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-lg font-bold text-slate-800">
          Belum Ada Mata Pelajaran
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Tambahkan mata pelajaran terlebih dahulu di menu Master Data untuk menyusun perangkat ajar terpadu.
        </p>
      </div>
    );
  }

  const totalAssignedJp = ganjilAssignedJp + genapAssignedJp;
  const totalTargetJp = ganjilStats.usableJp + genapStats.usableJp;
  const ganjilDelta = ganjilAssignedJp - ganjilStats.usableJp;
  const genapDelta = genapAssignedJp - genapStats.usableJp;
  const isAllPromesSynced =
    ganjilPromesJp === ganjilAssignedJp && genapPromesJp === genapAssignedJp;

  const updateCover = (patch: Partial<TeacherCoverConfig>) => {
    updateDraft((prev) => ({ ...prev, cover: { ...prev.cover, ...patch } }));
  };

  const renderPekanCard = (semCfg: SemesterWeekConfig) => {
    const stats = semCfg.semester === 'Ganjil' ? ganjilStats : genapStats;
    const semKey = semCfg.semester === 'Ganjil' ? 'ganjilConfig' : 'genapConfig';
    const isGanjil = semCfg.semester === 'Ganjil';

    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Semester {semCfg.semester}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {stats.totalEffectiveWeeks} pekan efektif · {stats.totalEffectiveJp} JP total · {stats.usableJp} JP inti tatap muka
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-slate-500">JP/Minggu</span>
              <input
                type="number"
                min={1}
                max={16}
                value={semCfg.jpPerMinggu}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(16, Math.round(Number(e.target.value) || 1)));
                  updateDraft((prev) => ({
                    ...prev,
                    [semKey]: { ...prev[semKey], jpPerMinggu: val },
                  }));
                }}
                className="w-16 px-2 py-1.5 border border-slate-300 rounded-lg text-center font-semibold tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-slate-500">Cadangan JP</span>
              <input
                type="number"
                min={0}
                max={60}
                value={semCfg.cadanganJp}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0)));
                  updateDraft((prev) => ({
                    ...prev,
                    [semKey]: { ...prev[semKey], cadanganJp: val },
                  }));
                }}
                className="w-16 px-2 py-1.5 border border-slate-300 rounded-lg text-center font-semibold tabular-nums"
              />
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600 text-left">
                <th className="py-2 pr-2 font-semibold w-24">Bulan</th>
                <th className="py-2 px-1 font-semibold w-14 text-center">Pekan</th>
                <th className="py-2 px-1 font-semibold">Klik Pekan Tidak Efektif</th>
                <th className="py-2 pl-2 font-semibold w-12 text-center">Efektif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {semCfg.months.map((m, mIdx) => {
                const mStat = stats.months[mIdx];
                return (
                  <tr key={m.monthIndex} className="align-top">
                    <td className="py-2.5 pr-2 font-semibold text-slate-800">{m.monthName}</td>
                    <td className="py-2 px-1 text-center">
                      <select
                        value={m.totalWeeks}
                        onChange={(e) => {
                          const tw = Math.max(1, Math.min(5, Number(e.target.value) || 4));
                          updateDraft((prev) => ({
                            ...prev,
                            [semKey]: {
                              ...prev[semKey],
                              months: prev[semKey].months.map((row) =>
                                row.monthIndex === m.monthIndex
                                  ? {
                                      ...row,
                                      totalWeeks: tw,
                                      nonEffectiveWeeks: row.nonEffectiveWeeks.filter((w) => w <= tw),
                                    }
                                  : row,
                              ),
                            },
                          }));
                        }}
                        className="px-1.5 py-1 border border-slate-300 rounded text-xs tabular-nums"
                      >
                        {[3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-1 space-y-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from({ length: m.totalWeeks }, (_, wi) => wi + 1).map((wNum) => {
                          const nonEff = m.nonEffectiveWeeks.includes(wNum);
                          return (
                            <button
                              key={wNum}
                              type="button"
                              onClick={() =>
                                handleToggleNonEffectiveWeek(semCfg.semester, m.monthIndex, wNum)
                              }
                              className={`w-8 h-7 rounded-md text-[11px] font-semibold border transition-colors tabular-nums ${
                                nonEff
                                  ? 'bg-rose-100 border-rose-300 text-rose-800 line-through'
                                  : isGanjil
                                    ? 'bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100'
                                    : 'bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100'
                              }`}
                              title={
                                nonEff
                                  ? `Klik untuk jadikan Pekan ${wNum} efektif`
                                  : `Klik untuk tandai Pekan ${wNum} tidak efektif`
                              }
                            >
                              P{wNum}
                            </button>
                          );
                        })}
                      </div>
                      {m.nonEffectiveWeeks.length > 0 && (
                        <div className="space-y-1">
                          {m.nonEffectiveWeeks.map((wNum) => (
                            <div key={wNum} className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-rose-700 w-7 shrink-0 tabular-nums">
                                P{wNum}
                              </span>
                              <input
                                type="text"
                                value={m.nonEffectiveReasons?.[String(wNum)] ?? ''}
                                onChange={(e) =>
                                  handleUpdateWeekReason(
                                    semCfg.semester,
                                    m.monthIndex,
                                    wNum,
                                    e.target.value,
                                  )
                                }
                                placeholder="Keterangan libur / ujian"
                                className="flex-1 px-2 py-1 text-[11px] border border-slate-200 rounded bg-slate-50 focus:bg-white focus:border-teal-500 focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pl-2 text-center font-bold text-slate-900 tabular-nums">
                      {mStat.effectiveWeeks}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // Printable preview content builder (also reused in hidden print:block layer)
  const renderPrintableContent = (mode: PerangkatTerpaduExportMode) => (
    <div className="space-y-8 text-slate-900">
      {(mode === 'all' || mode === 'cover') && (
        <div className="page-break-after-always">
          <TeacherCoverSheet
            cover={draft.cover}
            subjectNama={draft.subjectNama}
            tingkat={draft.tingkat}
            guruNama={draft.guruNama}
            guruNip={draft.guruNip}
            config={db.config}
          />
        </div>
      )}

      {(mode === 'all' || mode === 'cp_atp') && (
        <div className="bg-white p-6 space-y-4">
          <KopSuratHeader config={db.config} />
          <div className="text-center border-b border-slate-200 pb-3">
            <h2 className="font-display text-base font-bold uppercase">
              Capaian Pembelajaran (CP) & Distribusi ATP (+JP)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {draft.subjectNama} · Kelas {draft.tingkat} ({draft.fase}) · TA {draft.tahunAjaran} · Guru: {draft.guruNama || '-'}
            </p>
          </div>
          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-teal-700 text-white">
                <th className="border border-slate-300 px-2 py-1.5 w-8">No</th>
                <th className="border border-slate-300 px-2 py-1.5 w-40 text-left">Elemen CP</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Deskripsi Capaian Pembelajaran</th>
              </tr>
            </thead>
            <tbody>
              {draft.cpElemen.map((el, i) => (
                <tr key={el.id}>
                  <td className="border border-slate-300 px-2 py-1.5 text-center">{i + 1}</td>
                  <td className="border border-slate-300 px-2 py-1.5 font-semibold">{el.nama}</td>
                  <td className="border border-slate-300 px-2 py-1.5">{el.deskripsi}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-teal-700 text-white">
                <th className="border border-slate-300 px-2 py-1.5 w-10">Sem</th>
                <th className="border border-slate-300 px-2 py-1.5 w-20">Kode TP</th>
                <th className="border border-slate-300 px-2 py-1.5 w-36 text-left">Elemen & Materi</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Tujuan Pembelajaran</th>
                <th className="border border-slate-300 px-2 py-1.5 w-12">JP</th>
                <th className="border border-slate-300 px-2 py-1.5 w-32 text-left">Profil Lulusan</th>
              </tr>
            </thead>
            <tbody>
              {draft.items.map((it) => (
                <tr key={it.id}>
                  <td className="border border-slate-300 px-2 py-1.5 text-center">{it.semester === 'Ganjil' ? 'Gjl' : 'Gnp'}</td>
                  <td className="border border-slate-300 px-2 py-1.5 font-semibold">{it.kodeTp}</td>
                  <td className="border border-slate-300 px-2 py-1.5">
                    <span className="font-semibold block">{it.elemenCp}</span>
                    <span className="text-slate-600">{it.materiPokok}</span>
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5">{it.tujuanPembelajaran}</td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center font-bold tabular-nums">{it.alokasiJp}</td>
                  <td className="border border-slate-300 px-2 py-1.5">{it.profilLulusan}</td>
                </tr>
              ))}
              <tr className="bg-teal-50 font-bold">
                <td colSpan={4} className="border border-slate-300 px-2 py-1.5 text-right">
                  Total Alokasi JP Tahunan
                </td>
                <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">
                  {totalAssignedJp}
                </td>
                <td className="border border-slate-300 px-2 py-1.5" />
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {(mode === 'all' || mode === 'pekan') && (
        <div className="bg-white p-6 space-y-5">
          <KopSuratHeader config={db.config} />
          <div className="text-center border-b border-slate-200 pb-3">
            <h2 className="font-display text-base font-bold uppercase">
              Analisis & Perhitungan Pekan Efektif
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {draft.subjectNama} · Kelas {draft.tingkat} · TA {draft.tahunAjaran}
            </p>
          </div>
          {[draft.ganjilConfig, draft.genapConfig].map((semCfg) => {
            const st = computeSemesterWeekStats(semCfg);
            return (
              <div key={semCfg.semester} className="space-y-2">
                <h3 className="text-xs font-bold uppercase text-slate-800">
                  Semester {semCfg.semester} ({semCfg.jpPerMinggu} JP/Minggu · Cadangan {semCfg.cadanganJp} JP)
                </h3>
                <table className="w-full text-xs border-collapse border border-slate-300">
                  <thead>
                    <tr className={semCfg.semester === 'Ganjil' ? 'bg-teal-700 text-white' : 'bg-sky-700 text-white'}>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Bulan</th>
                      <th className="border border-slate-300 px-2 py-1.5 w-20">Jml Pekan</th>
                      <th className="border border-slate-300 px-2 py-1.5 w-24">Tdk Efektif</th>
                      <th className="border border-slate-300 px-2 py-1.5 w-20">Efektif</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {semCfg.months.map((m, i) => (
                      <tr key={m.monthIndex}>
                        <td className="border border-slate-300 px-2 py-1 font-semibold">{m.monthName}</td>
                        <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">{st.months[i].totalWeeks}</td>
                        <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">{st.months[i].nonEffectiveCount}</td>
                        <td className="border border-slate-300 px-2 py-1 text-center font-bold tabular-nums">{st.months[i].effectiveWeeks}</td>
                        <td className="border border-slate-300 px-2 py-1">
                          {Object.entries(m.nonEffectiveReasons ?? {})
                            .filter(([w]) => m.nonEffectiveWeeks.includes(Number(w)))
                            .map(([w, r]) => `P${w}: ${r}`)
                            .join('; ') || '-'}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-bold">
                      <td className="border border-slate-300 px-2 py-1.5">TOTAL</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">{st.totalCalendarWeeks}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">{st.totalNonEffectiveWeeks}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">{st.totalEffectiveWeeks}</td>
                      <td className="border border-slate-300 px-2 py-1.5 tabular-nums">
                        Total {st.totalEffectiveJp} JP · JP Inti {st.usableJp} JP
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}

      {(mode === 'all' || mode === 'prota') && (
        <div className="bg-white p-6 space-y-4">
          <KopSuratHeader config={db.config} />
          <div className="text-center border-b border-slate-200 pb-3">
            <h2 className="font-display text-base font-bold uppercase">
              Program Tahunan (Prota)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {draft.subjectNama} · Kelas {draft.tingkat} · TA {draft.tahunAjaran} · Target Pekan Efektif: {totalTargetJp} JP
            </p>
          </div>
          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-teal-700 text-white">
                <th className="border border-slate-300 px-2 py-1.5 w-14">Semester</th>
                <th className="border border-slate-300 px-2 py-1.5 w-20">Kode TP</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Materi & Tujuan Pembelajaran</th>
                <th className="border border-slate-300 px-2 py-1.5 w-12">JP</th>
                <th className="border border-slate-300 px-2 py-1.5 w-32 text-left">Profil Lulusan</th>
              </tr>
            </thead>
            <tbody>
              {draft.items.map((it) => (
                <tr key={it.id}>
                  <td className="border border-slate-300 px-2 py-1 text-center">{it.semester}</td>
                  <td className="border border-slate-300 px-2 py-1 font-semibold">{it.kodeTp}</td>
                  <td className="border border-slate-300 px-2 py-1">
                    <span className="font-semibold block">{it.materiPokok}</span>
                    <span className="text-slate-600">{it.tujuanPembelajaran}</span>
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-center font-bold tabular-nums">{it.alokasiJp}</td>
                  <td className="border border-slate-300 px-2 py-1">{it.profilLulusan}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(mode === 'all' || mode === 'promes_ganjil' || mode === 'promes_genap') &&
        (['Ganjil', 'Genap'] as const)
          .filter((s) => mode === 'all' || (s === 'Ganjil' ? mode === 'promes_ganjil' : mode === 'promes_genap'))
          .map((sem) => {
            const semCfg = sem === 'Ganjil' ? draft.ganjilConfig : draft.genapConfig;
            const cols = sem === 'Ganjil' ? ganjilWeekCols : genapWeekCols;
            const semItems = sem === 'Ganjil' ? ganjilItems : genapItems;
            return (
              <div key={sem} className="bg-white p-5 space-y-3">
                <KopSuratHeader config={db.config} />
                <div className="text-center border-b border-slate-200 pb-2">
                  <h2 className="font-display text-sm font-bold uppercase">
                    Program Semester (Promes) — Semester {sem}
                  </h2>
                  <p className="text-[11px] text-slate-600">
                    {draft.subjectNama} · Kelas {draft.tingkat} · {semCfg.jpPerMinggu} JP/Minggu · Guru: {draft.guruNama}
                  </p>
                </div>
                <table className="w-full text-[10px] border-collapse border border-slate-300">
                  <thead>
                    <tr className={sem === 'Ganjil' ? 'bg-teal-700 text-white' : 'bg-sky-700 text-white'}>
                      <th rowSpan={2} className="border border-slate-300 px-1 py-1 w-16">Kode TP</th>
                      <th rowSpan={2} className="border border-slate-300 px-1.5 py-1 text-left">Materi Pokok</th>
                      <th rowSpan={2} className="border border-slate-300 px-1 py-1 w-8">JP</th>
                      {semCfg.months.map((m) => (
                        <th key={m.monthIndex} colSpan={m.totalWeeks} className="border border-slate-300 px-0.5 py-0.5 text-center">
                          {m.monthName.slice(0, 3)}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {cols.map((c) => (
                        <th
                          key={c.key}
                          className={`border border-slate-300 w-5 py-0.5 text-center ${
                            c.isEffective ? 'bg-slate-100 text-slate-800' : 'bg-slate-200 text-slate-400'
                          }`}
                        >
                          {c.weekNum}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {semItems.map((it) => (
                      <tr key={it.id}>
                        <td className="border border-slate-300 px-1 py-1 font-semibold">{it.kodeTp}</td>
                        <td className="border border-slate-300 px-1.5 py-1">{it.materiPokok}</td>
                        <td className="border border-slate-300 px-1 py-1 text-center font-bold tabular-nums">{it.alokasiJp}</td>
                        {cols.map((c) => {
                          const v = c.isEffective ? Number(it.weekAllocations?.[c.key] ?? 0) : 0;
                          return (
                            <td
                              key={c.key}
                              className={`border border-slate-300 text-center tabular-nums ${
                                !c.isEffective
                                  ? 'bg-slate-100 text-slate-400'
                                  : v > 0
                                    ? 'bg-teal-50 text-teal-800 font-bold'
                                    : ''
                              }`}
                            >
                              {!c.isEffective ? '×' : v > 0 ? v : ''}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}

      {(mode === 'all' || mode === 'kktp') && (
        <div className="bg-white p-6 space-y-4">
          <KopSuratHeader config={db.config} />
          <div className="text-center border-b border-slate-200 pb-3">
            <h2 className="font-display text-base font-bold uppercase">
              Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
              {draft.subjectNama} · Kelas {draft.tingkat} · Ambang Tuntas: ≥ {draft.kktpThreshold}
            </p>
          </div>
          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-teal-700 text-white">
                <th className="border border-slate-300 px-2 py-1.5 w-24">Rentang</th>
                <th className="border border-slate-300 px-2 py-1.5 w-40 text-left">Predikat</th>
                <th className="border border-slate-300 px-2 py-1.5 w-24">Status</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Tindak Lanjut</th>
              </tr>
            </thead>
            <tbody>
              {draft.kktpIntervals.map((b) => (
                <tr key={b.id}>
                  <td className="border border-slate-300 px-2 py-1 text-center font-bold tabular-nums">{b.rentang}</td>
                  <td className="border border-slate-300 px-2 py-1">{b.predikat}</td>
                  <td className="border border-slate-300 px-2 py-1 text-center">{b.tuntas ? 'Tuntas' : 'Belum Tuntas'}</td>
                  <td className="border border-slate-300 px-2 py-1">{b.tindakLanjut}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <table className="w-full text-[11px] border-collapse border border-slate-300">
            <thead>
              <tr className="bg-teal-700 text-white">
                <th className="border border-slate-300 px-2 py-1.5 w-20">Kode TP</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Indikator KKTP</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Perlu Bimbingan</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Cukup</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Baik</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Sangat Baik</th>
              </tr>
            </thead>
            <tbody>
              {draft.items.map((it) => (
                <tr key={it.id}>
                  <td className="border border-slate-300 px-2 py-1 font-semibold">{it.kodeTp}</td>
                  <td className="border border-slate-300 px-2 py-1">{it.kktpIndikator}</td>
                  <td className="border border-slate-300 px-2 py-1">{it.rubrikPerluBimbingan}</td>
                  <td className="border border-slate-300 px-2 py-1">{it.rubrikCukup}</td>
                  <td className="border border-slate-300 px-2 py-1">{it.rubrikBaik}</td>
                  <td className="border border-slate-300 px-2 py-1">{it.rubrikSangatBaik}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
            <div className="pl-4">
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-14" />
              <p className="font-bold">{draft.cover.kepalaSekolah || db.config.kepalaSekolah || '-'}</p>
              <p className="font-mono text-[11px]">{formatNipLabel(draft.cover.nipKepalaSekolah || db.config.nipKepalaSekolah)}</p>
            </div>
            <div className="pl-4">
              <p>{db.config.kota ? `${db.config.kota}, ` : ''}{formatPrintDateDMY()}</p>
              <p>Guru Mata Pelajaran</p>
              <div className="h-14" />
              <p className="font-bold">{draft.guruNama || '-'}</p>
              <p className="font-mono text-[11px]">{formatNipLabel(draft.guruNip)}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const workflowTabs: Array<{ id: WorkflowTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'cover', label: '1. Cover', icon: Palette },
    { id: 'cp_atp', label: '2. CP & ATP (+JP)', icon: Layers },
    { id: 'pekan', label: '3. Pekan Efektif', icon: CalendarDays },
    { id: 'prota', label: '4. Prota', icon: BookOpen },
    { id: 'promes', label: '5. Promes', icon: CalendarRange },
    { id: 'kktp', label: '6. KKTP', icon: Award },
    { id: 'arsip', label: `Arsip (${archiveEntries.length})`, icon: FolderOpen },
  ];

  const activePromesCfg = promesSemester === 'Ganjil' ? draft.ganjilConfig : draft.genapConfig;
  const activePromesCols = promesSemester === 'Ganjil' ? ganjilWeekCols : genapWeekCols;
  const activePromesItems = promesSemester === 'Ganjil' ? ganjilItems : genapItems;

  return (
    <div className="space-y-5 no-print-wrap">
      {/* Header & Unified Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Perangkat Pembelajaran Terpadu
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Satu sumber data tersinkron: Cover Guru, CP, Distribusi ATP & JP, Pekan Efektif, Prota, Promes, dan KKTP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-teal-600" />
            Muat Default
          </button>
          <button
            type="button"
            onClick={() => handleSyncAllToPromes(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sinkron ke Promes
          </button>
          <button
            type="button"
            onClick={() => {
              setPreviewMode('all');
              setShowPreview(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Eye className="w-3.5 h-3.5" />
            Pratinjau & Cetak
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExportPdf('all')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={handleExportDocx}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-700 bg-white border border-sky-200 rounded-lg hover:bg-sky-50 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" />
            Word
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-700 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveCloud}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 disabled:opacity-60 shadow-2xs"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {isDirty ? 'Simpan Semua *' : 'Simpan Semua'}
          </button>
        </div>
      </div>

      {/* Shared Context Selector Bar (Subject, Grade, Master Data Teacher) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <label className="lg:col-span-4 space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Mata Pelajaran (Semua Mapel Sekolah)
            </span>
            <select
              value={activeSubject.id}
              onChange={(e) => onChangeSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              {assignedSubjects.length > 0 && otherSubjects.length > 0 ? (
                <>
                  <optgroup label="Mapel Tugas Anda">
                    {assignedSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama} ({s.kode})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Semua Mapel Sekolah">
                    {otherSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama} ({s.kode})
                      </option>
                    ))}
                  </optgroup>
                </>
              ) : (
                allSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama} ({s.kode})
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="lg:col-span-2 space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Kelas / Fase
            </span>
            <select
              value={tingkat}
              onChange={(e) => setTingkat(e.target.value as '7' | '8' | '9')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="7">Kelas 7 (Fase D)</option>
              <option value="8">Kelas 8 (Fase D)</option>
              <option value="9">Kelas 9 (Fase D)</option>
            </select>
          </label>

          <label className="lg:col-span-3 space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Guru Pengampu (Master Data)
            </span>
            <select
              value={
                masterTeachers.some((t) => normalizeTeacherName(t.nama) === normalizeTeacherName(draft.guruNama))
                  ? draft.guruNama
                  : '__custom__'
              }
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__custom__') return;
                const matched = findMasterTeacherByName(db, val);
                updateDraft((prev) => ({
                  ...prev,
                  guruNama: val,
                  guruNip: matched?.nip || prev.guruNip,
                }));
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              {!masterTeachers.some(
                (t) => normalizeTeacherName(t.nama) === normalizeTeacherName(draft.guruNama),
              ) && <option value="__custom__">{draft.guruNama || 'Pilih Guru Master...'}</option>}
              {masterTeachers.map((t) => (
                <option key={t.nama} value={t.nama}>
                  {t.nama}
                </option>
              ))}
            </select>
          </label>

          <div className="lg:col-span-3 flex gap-2 items-end">
            <label className="flex-1 space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                NIP / NUPTK
              </span>
              <input
                type="text"
                value={draft.guruNip}
                onChange={(e) => updateDraft((prev) => ({ ...prev, guruNip: e.target.value }))}
                placeholder="NIP Guru"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const t = resolveDefaultTeacherForSubject(activeSubject);
                updateDraft((prev) => ({ ...prev, guruNama: t.guruNama, guruNip: t.guruNip }));
                onNotify('info', `Identitas guru disinkronkan dari Master Data: ${t.guruNama}.`);
              }}
              className="px-2.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              title="Ambil nama & NIP guru dari Master Data mapel"
            >
              Sinkron
            </button>
          </div>
        </div>

        {/* Clean Live Sync Summary Strip (No Pills, Tabular Numerals) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2.5 border-t border-slate-100 text-xs text-slate-600 tabular-nums">
          <span>
            <strong className="text-slate-900">{draft.cpElemen.length}</strong> Elemen CP
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            <strong className="text-slate-900">{draft.items.length}</strong> TP ({ganjilItems.length} Gjl / {genapItems.length} Gnp)
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Pekan Efektif: <strong className="text-slate-900">{ganjilStats.totalEffectiveWeeks}</strong> Gjl /{' '}
            <strong className="text-slate-900">{genapStats.totalEffectiveWeeks}</strong> Gnp
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            JP ATP/Prota:{' '}
            <strong className={totalAssignedJp === totalTargetJp ? 'text-emerald-700' : 'text-amber-700'}>
              {totalAssignedJp} JP
            </strong>{' '}
            / Target Inti {totalTargetJp} JP
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className={isAllPromesSynced ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
            Promes: {ganjilPromesJp + genapPromesJp} / {totalAssignedJp} JP
            {isAllPromesSynced ? ' (Sinkron)' : ' (Perlu Sinkron)'}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            KKTP: <strong className="text-slate-900">≥ {draft.kktpThreshold}</strong>
          </span>
        </div>
      </div>

      {/* Unified Workflow Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 no-print">
        {workflowTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'border-teal-600 text-teal-800 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ========================= TAB 1: COVER ========================= */}
      {activeTab === 'cover' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start no-print">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Editor Cover Perangkat Guru
            </h2>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Judul Utama Cover</span>
                <input
                  type="text"
                  value={draft.cover.judulUtama}
                  onChange={(e) => updateCover({ judulUtama: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Subjudul Perangkat</span>
                <textarea
                  rows={2}
                  value={draft.cover.subJudul}
                  onChange={(e) => updateCover({ subJudul: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Instansi</span>
                  <input
                    type="text"
                    value={draft.cover.namaInstansi}
                    onChange={(e) => updateCover({ namaInstansi: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Sekolah</span>
                  <input
                    type="text"
                    value={draft.cover.namaSekolah}
                    onChange={(e) => updateCover({ namaSekolah: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Kepala Sekolah</span>
                  <input
                    type="text"
                    value={draft.cover.kepalaSekolah}
                    onChange={(e) => updateCover({ kepalaSekolah: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">NIP Kepala Sekolah</span>
                  <input
                    type="text"
                    value={draft.cover.nipKepalaSekolah}
                    onChange={(e) => updateCover({ nipKepalaSekolah: e.target.value })}
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Tema Tata Letak</span>
                <div className="grid grid-cols-2 gap-2">
                  {COVER_THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateCover({ theme: opt.id as CoverLayoutTheme })}
                      className={`text-left px-2.5 py-2 rounded-lg border transition-colors ${
                        draft.cover.theme === opt.id
                          ? 'border-teal-600 bg-teal-50 text-teal-900 font-semibold'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </label>

              <div className="space-y-1">
                <span className="font-medium text-slate-700 block">Palet Warna</span>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(COVER_ACCENT_PALETTES) as CoverAccentColor[]).map((colorKey) => {
                    const p = COVER_ACCENT_PALETTES[colorKey];
                    const active = draft.cover.accentColor === colorKey;
                    return (
                      <button
                        key={colorKey}
                        type="button"
                        onClick={() => updateCover({ accentColor: colorKey })}
                        className={`w-8 h-8 rounded-lg border-2 transition-transform ${
                          active ? 'border-slate-900 scale-105' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: p.primaryHex }}
                        title={p.label}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">Ilustrasi Pendukung</span>
                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => coverInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-800"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {uploadingCover ? 'Memproses...' : 'Unggah Gambar'}
                  </button>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCoverUpload}
                    className="hidden"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {COVER_IMAGE_PRESETS.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => updateCover({ imageKey: preset.key })}
                      className={`p-1.5 rounded-lg border text-left transition-colors ${
                        draft.cover.imageKey === preset.key
                          ? 'border-teal-600 bg-teal-50'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <img
                        src={preset.src}
                        alt={preset.label}
                        className="w-full h-16 object-cover rounded"
                      />
                      <span className="block text-[11px] font-semibold text-slate-800 mt-1 truncate">
                        {preset.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.cover.showKopLogos}
                  onChange={(e) => updateCover({ showKopLogos: e.target.checked })}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span className="text-slate-700 font-medium">Tampilkan Logo Dinas & Sekolah</span>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Catatan Bawah Cover</span>
                <input
                  type="text"
                  value={draft.cover.catatanCover}
                  onChange={(e) => updateCover({ catatanCover: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600">Pratinjau Cover A4</span>
              <button
                type="button"
                onClick={() => {
                  setPreviewMode('cover');
                  setShowPreview(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Cover
              </button>
            </div>
            <div className="shadow-sm rounded-xl overflow-hidden bg-white">
              <TeacherCoverSheet
                cover={draft.cover}
                subjectNama={draft.subjectNama}
                tingkat={draft.tingkat}
                guruNama={draft.guruNama}
                guruNip={draft.guruNip}
                config={db.config}
                compact
              />
            </div>
          </div>
        </div>
      )}

      {/* ========================= TAB 2: CP & ATP (+JP) ========================= */}
      {activeTab === 'cp_atp' && (
        <div className="space-y-5 no-print">
          {/* Elemen CP */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Capaian Pembelajaran (CP)
                </h2>
                <p className="text-xs text-slate-500">{draft.referensiRegulasi}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateDraft((prev) => ({
                    ...prev,
                    cpElemen: [
                      ...prev.cpElemen,
                      { id: `cp_el_${Date.now().toString(36)}`, nama: 'Elemen Baru', deskripsi: '' },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Elemen
              </button>
            </div>

            <div className="space-y-3">
              {draft.cpElemen.map((el, idx) => (
                <div key={el.id} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-start border-t border-slate-100 pt-3">
                  <input
                    type="text"
                    value={el.nama}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        cpElemen: prev.cpElemen.map((row) =>
                          row.id === el.id ? { ...row, nama: e.target.value } : row,
                        ),
                      }))
                    }
                    placeholder={`Nama Elemen ${idx + 1}`}
                    className="md:col-span-3 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={el.deskripsi}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        cpElemen: prev.cpElemen.map((row) =>
                          row.id === el.id ? { ...row, deskripsi: e.target.value } : row,
                        ),
                      }))
                    }
                    placeholder="Deskripsi Capaian Pembelajaran..."
                    className="md:col-span-8 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        cpElemen: prev.cpElemen.filter((row) => row.id !== el.id),
                      }))
                    }
                    className="md:col-span-1 p-2 text-slate-400 hover:text-rose-600 justify-self-end"
                    title="Hapus Elemen CP"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Single Source of Truth ATP Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Distribusi ATP & Alokasi JP (Sumber Tunggal Prota, Promes & KKTP)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Setiap perubahan di sini otomatis memperbarui Prota, Promes, dan KKTP · Ganjil {ganjilAssignedJp}/{ganjilStats.usableJp} JP · Genap {genapAssignedJp}/{genapStats.usableJp} JP
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSyncAllToPromes(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sesuaikan JP ke Pekan Efektif
                </button>
                <button
                  type="button"
                  onClick={() => handleAddTpItem('Ganjil')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah TP
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[920px]">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 text-left">
                    <th className="py-2 pr-2 font-semibold w-20">Sem.</th>
                    <th className="py-2 px-1 font-semibold w-24">Kode TP</th>
                    <th className="py-2 px-1 font-semibold w-40">Elemen & Materi</th>
                    <th className="py-2 px-1 font-semibold">Tujuan Pembelajaran</th>
                    <th className="py-2 px-1 font-semibold w-16 text-center">JP</th>
                    <th className="py-2 px-1 font-semibold w-36">Profil Lulusan</th>
                    <th className="py-2 pl-2 font-semibold w-24 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.items.map((it, idx) => (
                    <tr key={it.id} className="align-top">
                      <td className="py-2.5 pr-2">
                        <select
                          value={it.semester}
                          onChange={(e) =>
                            updateTpItem(it.id, {
                              semester: e.target.value as 'Ganjil' | 'Genap',
                              weekAllocations: {},
                            })
                          }
                          className="w-full px-1.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium"
                        >
                          <option value="Ganjil">Ganjil</option>
                          <option value="Genap">Genap</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-1">
                        <input
                          type="text"
                          value={it.kodeTp}
                          onChange={(e) => updateTpItem(it.id, { kodeTp: e.target.value })}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-semibold text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-1 space-y-1">
                        <select
                          value={it.elemenCp}
                          onChange={(e) => updateTpItem(it.id, { elemenCp: e.target.value })}
                          className="w-full px-1.5 py-1 border border-slate-300 rounded-md text-[11px]"
                        >
                          {draft.cpElemen.map((el) => (
                            <option key={el.id} value={el.nama}>
                              {el.nama}
                            </option>
                          ))}
                          {!draft.cpElemen.some((el) => el.nama === it.elemenCp) && (
                            <option value={it.elemenCp}>{it.elemenCp}</option>
                          )}
                        </select>
                        <input
                          type="text"
                          value={it.materiPokok}
                          onChange={(e) => updateTpItem(it.id, { materiPokok: e.target.value })}
                          placeholder="Materi pokok"
                          className="w-full px-2 py-1 border border-slate-200 rounded-md text-[11px]"
                        />
                      </td>
                      <td className="py-2.5 px-1">
                        <textarea
                          rows={2}
                          value={it.tujuanPembelajaran}
                          onChange={(e) =>
                            updateTpItem(it.id, { tujuanPembelajaran: e.target.value })
                          }
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-1">
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={it.alokasiJp}
                          onChange={(e) =>
                            updateTpItem(it.id, {
                              alokasiJp: Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 1))),
                            })
                          }
                          className="w-full px-1.5 py-1.5 border border-slate-300 rounded-md text-center font-bold tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-1">
                        <input
                          type="text"
                          value={it.profilLulusan}
                          onChange={(e) => updateTpItem(it.id, { profilLulusan: e.target.value })}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-[11px]"
                        />
                      </td>
                      <td className="py-2.5 pl-2">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveTpItem(idx, -1)}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                            title="Naikkan"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.items.length - 1}
                            onClick={() => handleMoveTpItem(idx, 1)}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                            title="Turunkan"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTpItem(it.id)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Hapus TP"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================= TAB 3: PEKAN EFEKTIF ========================= */}
      {activeTab === 'pekan' && (
        <div className="space-y-5 no-print">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {renderPekanCard(draft.ganjilConfig)}
            {renderPekanCard(draft.genapConfig)}
          </div>
        </div>
      )}

      {/* ========================= TAB 4: PROTA ========================= */}
      {activeTab === 'prota' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Program Tahunan (Prota) — Tersinkron dengan CP, ATP & Pekan Efektif
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Ganjil: {ganjilAssignedJp} JP (Target {ganjilStats.usableJp} JP, selisih {ganjilDelta >= 0 ? `+${ganjilDelta}` : ganjilDelta}) · Genap: {genapAssignedJp} JP (Target {genapStats.usableJp} JP, selisih {genapDelta >= 0 ? `+${genapDelta}` : genapDelta})
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden text-xs">
                {(['Semua', 'Ganjil', 'Genap'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setProtaFilter(f)}
                    className={`px-3 py-1.5 font-medium ${
                      protaFilter === f
                        ? 'bg-teal-600 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleSyncAllToPromes(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Pas-kan JP & Promes
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 text-left">
                  <th className="py-2 pr-2 font-semibold w-16">Sem.</th>
                  <th className="py-2 px-1 font-semibold w-24">Kode TP</th>
                  <th className="py-2 px-1 font-semibold">Materi & Tujuan Pembelajaran</th>
                  <th className="py-2 px-1 font-semibold w-20 text-center">Alokasi JP</th>
                  <th className="py-2 px-1 font-semibold w-24 text-center">Promes</th>
                  <th className="py-2 pl-2 font-semibold w-36">Profil Lulusan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draft.items
                  .filter((it) => protaFilter === 'Semua' || it.semester === protaFilter)
                  .map((it) => {
                    const sched = getItemScheduledJp(
                      it,
                      it.semester === 'Ganjil' ? draft.ganjilConfig : draft.genapConfig,
                    );
                    const matched = sched === it.alokasiJp;
                    return (
                      <tr key={it.id} className="align-top">
                        <td className="py-2.5 pr-2 font-medium text-slate-700">{it.semester}</td>
                        <td className="py-2.5 px-1 font-semibold text-slate-900">{it.kodeTp}</td>
                        <td className="py-2.5 px-1">
                          <span className="font-semibold text-slate-900 block">{it.materiPokok}</span>
                          <span className="text-slate-600">{it.tujuanPembelajaran}</span>
                        </td>
                        <td className="py-2.5 px-1 text-center">
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={it.alokasiJp}
                            onChange={(e) =>
                              updateTpItem(it.id, {
                                alokasiJp: Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 1))),
                              })
                            }
                            className="w-16 px-1.5 py-1 border border-slate-300 rounded text-center font-bold tabular-nums"
                          />
                        </td>
                        <td className="py-2.5 px-1 text-center font-semibold tabular-nums">
                          <span className={matched ? 'text-emerald-700' : 'text-amber-700'}>
                            {sched} / {it.alokasiJp}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 text-slate-600">{it.profilLulusan}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================= TAB 5: PROMES ========================= */}
      {activeTab === 'promes' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Program Semester (Promes) — Terhubung Otomatis ke ATP & Pekan Efektif
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Kolom abu-abu (×) adalah pekan tidak efektif. Total terjadwal:{' '}
                {promesSemester === 'Ganjil' ? `${ganjilPromesJp} / ${ganjilAssignedJp}` : `${genapPromesJp} / ${genapAssignedJp}`} JP.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden text-xs">
                {(['Ganjil', 'Genap'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setPromesSemester(s)}
                    className={`px-3 py-1.5 font-medium ${
                      promesSemester === s
                        ? s === 'Ganjil'
                          ? 'bg-teal-600 text-white'
                          : 'bg-sky-600 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Semester {s}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  updateDraft((prev) => ({
                    ...prev,
                    items: autoDistributeUnifiedPromesWeeks(
                      prev.items,
                      promesSemester === 'Ganjil' ? prev.ganjilConfig : prev.genapConfig,
                      promesSemester,
                    ),
                  }));
                  onNotify('success', `Distribusi pekan Promes ${promesSemester} diperbarui otomatis.`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Distribusi Otomatis
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-[11px] border-collapse min-w-[960px]">
              <thead>
                <tr className={promesSemester === 'Ganjil' ? 'bg-teal-700 text-white' : 'bg-sky-700 text-white'}>
                  <th rowSpan={2} className="border border-white/20 px-2 py-1.5 text-left sticky left-0 z-10 bg-inherit min-w-[180px]">
                    TP / Materi Pokok
                  </th>
                  <th rowSpan={2} className="border border-white/20 px-1.5 py-1.5 w-12 text-center">JP</th>
                  <th rowSpan={2} className="border border-white/20 px-1.5 py-1.5 w-12 text-center">Isi</th>
                  {activePromesCfg.months.map((m) => (
                    <th key={m.monthIndex} colSpan={m.totalWeeks} className="border border-white/20 px-1 py-1 text-center font-semibold">
                      {m.monthName.slice(0, 3)}
                    </th>
                  ))}
                </tr>
                <tr className="bg-slate-100 text-slate-700">
                  {activePromesCols.map((c) => (
                    <th
                      key={c.key}
                      title={c.isEffective ? `${c.monthName} Pekan ${c.weekNum}` : `${c.monthName} P${c.weekNum}: ${c.reason}`}
                      className={`border border-slate-200 w-9 py-1 text-center tabular-nums ${
                        c.isEffective ? 'font-semibold' : 'bg-slate-200 text-slate-400'
                      }`}
                    >
                      {c.weekNum}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activePromesItems.map((it) => {
                  const sched = getItemScheduledJp(it, activePromesCfg);
                  const ok = sched === it.alokasiJp;
                  return (
                    <tr key={it.id}>
                      <td className="border-r border-slate-200 px-2 py-1.5 sticky left-0 z-10 bg-white">
                        <span className="font-bold text-slate-900">{it.kodeTp}</span>
                        <span className="block text-[10px] text-slate-500 truncate max-w-[170px]" title={it.materiPokok}>
                          {it.materiPokok}
                        </span>
                      </td>
                      <td className="border-r border-slate-200 px-1 py-1 text-center font-bold tabular-nums">
                        {it.alokasiJp}
                      </td>
                      <td className={`border-r border-slate-200 px-1 py-1 text-center font-bold tabular-nums ${ok ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {sched}
                      </td>
                      {activePromesCols.map((c) => {
                        const val = Number(it.weekAllocations?.[c.key] ?? 0);
                        if (!c.isEffective) {
                          return (
                            <td
                              key={c.key}
                              title={c.reason}
                              className="border-r border-slate-200 bg-slate-100 text-slate-400 text-center select-none"
                            >
                              ×
                            </td>
                          );
                        }
                        return (
                          <td
                            key={c.key}
                            className={`border-r border-slate-200 p-0.5 ${val > 0 ? 'bg-teal-50/70' : ''}`}
                          >
                            <input
                              type="number"
                              min={0}
                              max={16}
                              value={val > 0 ? val : ''}
                              onChange={(e) => handleUpdatePromesCell(it.id, c.key, e.target.value)}
                              className="w-8 h-7 text-center text-[11px] font-semibold bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 rounded tabular-nums"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================= TAB 6: KKTP ========================= */}
      {activeTab === 'kktp' && (
        <div className="space-y-5 no-print">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Pengaturan Interval & Kriteria KKTP
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Terhubung langsung ke seluruh Tujuan Pembelajaran (TP) pada CP, ATP, Prota & Promes.
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3 text-xs">
                <label className="space-y-1">
                  <span className="block font-medium text-slate-600">Ambang Tuntas</span>
                  <input
                    type="number"
                    min={40}
                    max={95}
                    value={draft.kktpThreshold}
                    onChange={(e) => {
                      const val = Math.max(40, Math.min(95, Math.round(Number(e.target.value) || 75)));
                      updateDraft((prev) => ({
                        ...prev,
                        kktpThreshold: val,
                        kktpIntervals: buildDefaultKktpIntervals(val),
                      }));
                    }}
                    className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg text-center font-bold tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-medium text-slate-600">Pendekatan</span>
                  <select
                    value={draft.kktpMethod}
                    onChange={(e) =>
                      updateDraft((prev) => ({ ...prev, kktpMethod: e.target.value as KktpMethodType }))
                    }
                    className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-medium"
                  >
                    <option value="interval_nilai">Interval Nilai</option>
                    <option value="rubrik_4_level">Rubrik 4 Level</option>
                    <option value="deskripsi_kriteria">Deskripsi Kriteria</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 text-left">
                    <th className="py-2 pr-2 w-28">Rentang</th>
                    <th className="py-2 px-1 w-44">Predikat</th>
                    <th className="py-2 px-1 w-28 text-center">Status</th>
                    <th className="py-2 pl-2">Tindak Lanjut (Remedial / Pengayaan)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.kktpIntervals.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2 pr-2">
                        <input
                          type="text"
                          value={b.rentang}
                          onChange={(e) =>
                            updateDraft((prev) => ({
                              ...prev,
                              kktpIntervals: prev.kktpIntervals.map((row) =>
                                row.id === b.id ? { ...row, rentang: e.target.value } : row,
                              ),
                            }))
                          }
                          className="w-full px-2 py-1 border border-slate-300 rounded font-bold text-center tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-1">
                        <input
                          type="text"
                          value={b.predikat}
                          onChange={(e) =>
                            updateDraft((prev) => ({
                              ...prev,
                              kktpIntervals: prev.kktpIntervals.map((row) =>
                                row.id === b.id ? { ...row, predikat: e.target.value } : row,
                              ),
                            }))
                          }
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2 px-1 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              kktpIntervals: prev.kktpIntervals.map((row) =>
                                row.id === b.id ? { ...row, tuntas: !row.tuntas } : row,
                              ),
                            }))
                          }
                          className={`text-xs font-semibold ${b.tuntas ? 'text-emerald-700' : 'text-rose-700'}`}
                        >
                          {b.tuntas ? 'Tuntas' : 'Belum Tuntas'}
                        </button>
                      </td>
                      <td className="py-2 pl-2">
                        <input
                          type="text"
                          value={b.tindakLanjut}
                          onChange={(e) =>
                            updateDraft((prev) => ({
                              ...prev,
                              kktpIntervals: prev.kktpIntervals.map((row) =>
                                row.id === b.id ? { ...row, tindakLanjut: e.target.value } : row,
                              ),
                            }))
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Indikator & Rubrik KKTP per Tujuan Pembelajaran ({draft.items.length} TP)
            </h3>
            <div className="space-y-4">
              {draft.items.map((it) => (
                <div key={it.id} className="border-t border-slate-100 pt-3.5 space-y-2">
                  <div className="flex flex-wrap items-baseline gap-2 text-xs">
                    <span className="font-bold text-teal-800">{it.kodeTp}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-900">{it.materiPokok}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 tabular-nums">{it.semester} · {it.alokasiJp} JP</span>
                  </div>
                  <input
                    type="text"
                    value={it.kktpIndikator}
                    onChange={(e) => updateTpItem(it.id, { kktpIndikator: e.target.value })}
                    placeholder="Indikator ketercapaian TP..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                  />
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                    <label className="space-y-1">
                      <span className="font-semibold text-rose-700">Perlu Bimbingan</span>
                      <textarea
                        rows={2}
                        value={it.rubrikPerluBimbingan}
                        onChange={(e) => updateTpItem(it.id, { rubrikPerluBimbingan: e.target.value })}
                        className="w-full px-2 py-1 border border-slate-200 rounded-md"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-amber-700">Cukup</span>
                      <textarea
                        rows={2}
                        value={it.rubrikCukup}
                        onChange={(e) => updateTpItem(it.id, { rubrikCukup: e.target.value })}
                        className="w-full px-2 py-1 border border-slate-200 rounded-md"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-teal-700">Baik (Tuntas)</span>
                      <textarea
                        rows={2}
                        value={it.rubrikBaik}
                        onChange={(e) => updateTpItem(it.id, { rubrikBaik: e.target.value })}
                        className="w-full px-2 py-1 border border-slate-200 rounded-md"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-sky-700">Sangat Baik</span>
                      <textarea
                        rows={2}
                        value={it.rubrikSangatBaik}
                        onChange={(e) => updateTpItem(it.id, { rubrikSangatBaik: e.target.value })}
                        className="w-full px-2 py-1 border border-slate-200 rounded-md"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================= TAB 7: ARSIP ========================= */}
      {activeTab === 'arsip' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Arsip Cloud Perangkat Terpadu
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Menggabungkan arsip Prota/Promes dan CP/ATP/KKTP secara otomatis berdasarkan mata pelajaran, kelas, dan tahun ajaran.
            </p>
          </div>

          {archiveEntries.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Belum ada perangkat tersimpan di cloud. Klik tombol <strong>Simpan Semua</strong> untuk menyimpan perangkat aktif.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {archiveEntries.map((entry) => (
                <div
                  key={entry.key}
                  className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-teal-300 transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-900 leading-snug">
                        {entry.subjectNama}
                      </h3>
                      <span className="text-[11px] font-semibold text-teal-700 shrink-0">
                        Kelas {entry.tingkat}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{entry.guruNama || '-'}</p>
                    <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                      TA {entry.tahunAjaran} · {entry.tpCount} TP · {entry.totalJp} JP
                      {entry.kktpThreshold !== null ? ` · KKTP ≥ ${entry.kktpThreshold}` : ''}
                    </p>
                    <p className="text-[11px] mt-1 font-medium inline-flex items-center gap-1 text-slate-600">
                      {entry.status === 'synced' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Lengkap & Tersinkron</span>
                        </>
                      ) : entry.status === 'prota_only' ? (
                        <span className="text-amber-700">Arsip Prota/Promes (klik Muat untuk lengkapi CP & KKTP)</span>
                      ) : (
                        <span className="text-sky-700">Arsip CP/ATP/KKTP (klik Muat untuk lengkapi Pekan & Promes)</span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleLoadArchive(entry)}
                      className="flex-1 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                    >
                      Muat & Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(entry)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 border border-slate-200 rounded-lg"
                      title="Hapus Arsip"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Print Preview Modal */}
      {showPreview && (
        <PrintPreviewModal
          open={showPreview}
          title={`Pratinjau Perangkat Terpadu — ${draft.subjectNama} Kelas ${draft.tingkat}`}
          subtitle={`Guru: ${draft.guruNama || '-'} · TA ${draft.tahunAjaran} · Pilih bagian yang ingin dicetak`}
          paperOrientation={
            previewMode === 'promes_ganjil' || previewMode === 'promes_genap' || previewMode === 'all'
              ? 'landscape'
              : 'portrait'
          }
          onClose={() => setShowPreview(false)}
          onPrintNow={() => window.print()}
          onDownloadPdf={() => handleExportPdf(previewMode)}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 no-print">
            <select
              value={previewMode}
              onChange={(e) => setPreviewMode(e.target.value as PerangkatTerpaduExportMode)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-medium text-slate-800"
            >
              <option value="all">Semua Bagian Lengkap</option>
              <option value="cover">Cover Perangkat Guru</option>
              <option value="cp_atp">CP & Distribusi ATP (+JP)</option>
              <option value="pekan">Pekan Efektif</option>
              <option value="prota">Program Tahunan (Prota)</option>
              <option value="promes_ganjil">Promes Semester Ganjil</option>
              <option value="promes_genap">Promes Semester Genap</option>
              <option value="kktp">Penentuan KKTP</option>
            </select>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportDocx}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100"
              >
                <FileText className="w-3.5 h-3.5" />
                Unduh Word
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Unduh Excel
              </button>
            </div>
          </div>
          {renderPrintableContent(previewMode)}
        </PrintPreviewModal>
      )}

      {/* Hidden Print Layer for Browser Print */}
      <div className="hidden print:block">{renderPrintableContent(previewMode)}</div>

      {/* Confirm Delete Archive */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Arsip Perangkat?"
        message={
          deleteTarget
            ? `Arsip ${deleteTarget.subjectNama} Kelas ${deleteTarget.tingkat} (TA ${deleteTarget.tahunAjaran}) akan dihapus permanen dari cloud.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await onDeleteUnified({
            protaPlanId: target.protaPlan?.id,
            cpPlanId: target.cpPlan?.id,
          });
        }}
      />
    </div>
  );
}
