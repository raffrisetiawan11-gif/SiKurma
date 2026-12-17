import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarRange,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  DatabaseState,
  ProtaAtpItem,
  ProtaPromesPlan,
  RoleMode,
  SemesterWeekConfig,
  Subject,
  UserAccount,
} from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from '../utils/calculations.ts';
import {
  autoDistributePromesWeeks,
  buildCpSummaryText,
  buildDefaultAtpFromKurikulum,
  computeSemesterWeekStats,
  createNewProtaPromesDraft,
  getItemScheduledJp,
  getSemesterWeekColumns,
  getSubjectCpSpec,
  inferSubjectDefaultJp,
} from '../utils/protaPromesData.ts';
import {
  exportProtaPromesDocx,
  exportProtaPromesExcel,
  exportProtaPromesPdf,
  type ProtaPromesExportMode,
} from '../utils/protaPromesExport.ts';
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
import { ConfirmDialog } from './UiPrimitives.tsx';

interface ProtaPromesViewProps {
  db: DatabaseState;
  roleMode: RoleMode;
  currentUser: UserAccount;
  selectedSubjectId: string;
  onChangeSubject: (subjectId: string) => void;
  onSavePlan: (
    payload: Omit<ProtaPromesPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<string>;
  onDeletePlan: (planId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type SubTab = 'pekan_efektif' | 'prota' | 'promes';

export function ProtaPromesView({
  db,
  roleMode,
  currentUser,
  selectedSubjectId,
  onChangeSubject,
  onSavePlan,
  onDeletePlan,
  onNotify,
}: ProtaPromesViewProps) {
  const assignedSubjects = useMemo(
    () => getAllowedSubjectsForUser(currentUser, db.subjects),
    [currentUser, db.subjects],
  );

  const selectableSubjects = db.subjects;

  const otherSchoolSubjects = useMemo(() => {
    const assignedSet = new Set(assignedSubjects.map((s) => s.id));
    return selectableSubjects.filter((s) => !assignedSet.has(s.id));
  }, [assignedSubjects, selectableSubjects]);

  const activeSubject = useMemo(() => {
    const fromAll = selectableSubjects.find((s) => s.id === selectedSubjectId);
    if (fromAll) return fromAll;
    return assignedSubjects[0] ?? selectableSubjects[0];
  }, [selectableSubjects, assignedSubjects, selectedSubjectId]);

  const [tingkat, setTingkat] = useState<'7' | '8' | '9'>('7');
  const [subTab, setSubTab] = useState<SubTab>('pekan_efektif');
  const [promesSemester, setPromesSemester] = useState<'Ganjil' | 'Genap'>(
    db.config.semester === 'Genap' ? 'Genap' : 'Ganjil',
  );
  const [protaFilterSem, setProtaFilterSem] = useState<'ALL' | 'Ganjil' | 'Genap'>('ALL');
  const [showCpDetail, setShowCpDetail] = useState(true);

  const savedPlans = useMemo(() => {
    const all = db.protaPromesPlans ?? [];
    if (roleMode === 'kurikulum' && currentUser.role === 'kurikulum') return all;
    const assignedIds = new Set(assignedSubjects.map((s) => s.id));
    return all.filter((p) => assignedIds.has(p.subjectId) || p.guruUid === currentUser.id);
  }, [db.protaPromesPlans, roleMode, currentUser.role, currentUser.id, assignedSubjects]);

  const masterTeachers = useMemo(() => buildMasterTeacherOptions(db), [db]);

  const resolveMasterTeacherForSubject = (
    sub: Subject,
    grade: '7' | '8' | '9',
  ): { nama: string; nip: string } => {
    // 1. If logged-in Guru Mapel is assigned to this subject, default to them (with Master NIP)
    if (
      currentUser.role === 'guru' &&
      canUserAccessSubject(currentUser, sub.id) &&
      currentUser.nama.trim()
    ) {
      return {
        nama: currentUser.nama.trim(),
        nip:
          inferUserNip(currentUser, db) ||
          findMasterTeacherByName(db, currentUser.nama)?.nip ||
          normalizeNipValue(sub.nipGuru),
      };
    }

    // 2. Check Jadwal Pelajaran load teacher specifically for this subject & grade level
    const gradeClassIds = new Set(
      db.classes.filter((c) => c.tingkat === grade).map((c) => c.id),
    );
    const loadForGrade = (db.timetable?.loads ?? []).find(
      (l) =>
        l.subjectId === sub.id &&
        gradeClassIds.has(l.classId) &&
        normalizeTeacherName(l.teacherName),
    );
    if (loadForGrade?.teacherName.trim()) {
      const matched = findMasterTeacherByName(db, loadForGrade.teacherName);
      return {
        nama: matched?.nama ?? loadForGrade.teacherName.trim(),
        nip: matched?.nip || normalizeNipValue(loadForGrade.teacherNip) || normalizeNipValue(sub.nipGuru),
      };
    }

    // 3. Primary Master Data Mata Pelajaran Guru Pengampu
    if (normalizeTeacherName(sub.guruPengampu)) {
      const matched = findMasterTeacherByName(db, sub.guruPengampu);
      return {
        nama: matched?.nama ?? sub.guruPengampu.trim(),
        nip: normalizeNipValue(sub.nipGuru) || matched?.nip || '',
      };
    }

    // 4. Active Guru account assigned to this subject in Master Data Akun Staff
    const assignedUser = (db.users ?? []).find(
      (u) => u.active && u.role === 'guru' && (u.subjectIds ?? []).includes(sub.id),
    );
    if (assignedUser) {
      return {
        nama: assignedUser.nama.trim(),
        nip: inferUserNip(assignedUser, db),
      };
    }

    return {
      nama: currentUser.nama || 'Guru Mapel',
      nip: inferUserNip(currentUser, db) || '',
    };
  };

  const makeInitialDraft = (subjectId: string, grade: '7' | '8' | '9') => {
    const sub =
      selectableSubjects.find((s) => s.id === subjectId) ??
      activeSubject;
    if (!sub) return null;

    const masterDefault = resolveMasterTeacherForSubject(sub, grade);
    const existing =
      savedPlans.find(
        (p) =>
          p.subjectId === sub.id &&
          p.tingkat === grade &&
          p.tahunAjaran === db.config.tahunAjaran &&
          p.guruUid === currentUser.id,
      ) ??
      savedPlans.find(
        (p) =>
          p.subjectId === sub.id &&
          p.tingkat === grade &&
          p.tahunAjaran === db.config.tahunAjaran,
      );
    if (existing) {
      const canModifyExisting =
        currentUser.role === 'kurikulum' || existing.guruUid === currentUser.id;
      const existingMaster = findMasterTeacherByName(db, existing.guruNama);
      return {
        editingId: canModifyExisting ? existing.id : undefined,
        draft: {
          subjectId: existing.subjectId,
          subjectNama: existing.subjectNama,
          tingkat: existing.tingkat,
          fase: existing.fase,
          tahunAjaran: existing.tahunAjaran,
          cpSummary: existing.cpSummary,
          ganjilConfig: existing.ganjilConfig,
          genapConfig: existing.genapConfig,
          items: existing.items,
          guruNama: canModifyExisting
            ? existingMaster?.nama || existing.guruNama || masterDefault.nama
            : masterDefault.nama,
          guruNip: canModifyExisting
            ? existingMaster?.nip ||
              normalizeNipValue(existing.guruNip) ||
              masterDefault.nip
            : masterDefault.nip,
        },
      };
    }

    const inferredJp = inferSubjectDefaultJp(sub, db.timetable?.loads);
    const fresh = createNewProtaPromesDraft({
      subject: sub,
      tingkat: grade,
      tahunAjaran: db.config.tahunAjaran || '2026/2027',
      guruUid: currentUser.id,
      guruNama: masterDefault.nama,
      guruNip: masterDefault.nip,
      jpPerMinggu: inferredJp,
    });
    const { guruUid: _omit, ...draftWithoutUid } = fresh;
    return { editingId: undefined as string | undefined, draft: draftWithoutUid };
  };

  const [editingPlanId, setEditingPlanId] = useState<string | undefined>(() => {
    if (!activeSubject) return undefined;
    return makeInitialDraft(activeSubject.id, '7')?.editingId;
  });

  const [draft, setDraft] = useState<
    Omit<ProtaPromesPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'> | null
  >(() => {
    if (!activeSubject) return null;
    return makeInitialDraft(activeSubject.id, '7')?.draft ?? null;
  });

  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [printMode, setPrintMode] = useState<ProtaPromesExportMode>('all');
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [manualTeacherMode, setManualTeacherMode] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Switch subject or tingkat if not dirty or explicitly changed
  const handleSelectSubjectOrGrade = (nextSubjectId: string, nextGrade: '7' | '8' | '9') => {
    if (nextSubjectId !== selectedSubjectId) {
      onChangeSubject(nextSubjectId);
    }
    setTingkat(nextGrade);
    const built = makeInitialDraft(nextSubjectId, nextGrade);
    if (built) {
      setEditingPlanId(built.editingId);
      setDraft(built.draft);
      setManualTeacherMode(false);
      setDirty(false);
    }
  };

  // Sync initial draft when subjects become ready or catalog changes
  useEffect(() => {
    if (!activeSubject) {
      if (draft !== null) {
        setDraft(null);
        setEditingPlanId(undefined);
        setDirty(false);
      }
      return;
    }
    const isDraftSubjectValid =
      draft && selectableSubjects.some((s) => s.id === draft.subjectId);
    if (!draft || !isDraftSubjectValid) {
      const built = makeInitialDraft(activeSubject.id, tingkat);
      if (built) {
        setEditingPlanId(built.editingId);
        setDraft(built.draft);
        setManualTeacherMode(false);
        setDirty(false);
      }
    }
  }, [activeSubject, selectableSubjects, draft, tingkat]);

  const cpSpec = useMemo(
    () => getSubjectCpSpec(draft?.subjectNama || activeSubject?.nama || ''),
    [draft?.subjectNama, activeSubject?.nama],
  );

  const ganjilStats = useMemo(
    () => (draft ? computeSemesterWeekStats(draft.ganjilConfig) : null),
    [draft],
  );
  const genapStats = useMemo(
    () => (draft ? computeSemesterWeekStats(draft.genapConfig) : null),
    [draft],
  );

  const protaTotals = useMemo(() => {
    if (!draft) return { ganjil: 0, genap: 0, total: 0, mismatchedPromes: 0 };
    let ganjil = 0;
    let genap = 0;
    let mismatchedPromes = 0;
    for (const item of draft.items) {
      if (item.semester === 'Ganjil') {
        ganjil += item.alokasiJp;
        if (getItemScheduledJp(item, draft.ganjilConfig) !== item.alokasiJp) {
          mismatchedPromes += 1;
        }
      } else {
        genap += item.alokasiJp;
        if (getItemScheduledJp(item, draft.genapConfig) !== item.alokasiJp) {
          mismatchedPromes += 1;
        }
      }
    }
    return { ganjil, genap, total: ganjil + genap, mismatchedPromes };
  }, [draft]);

  if (!activeSubject || !draft || !ganjilStats || !genapStats) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <p className="text-sm font-medium text-slate-600">
          Belum ada mata pelajaran yang ditugaskan. Hubungi Urusan Kurikulum di Master Data.
        </p>
      </div>
    );
  }

  const updateSemesterConfig = (
    semester: 'Ganjil' | 'Genap',
    updater: (prev: SemesterWeekConfig) => SemesterWeekConfig,
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const key = semester === 'Ganjil' ? 'ganjilConfig' : 'genapConfig';
      return {
        ...prev,
        [key]: updater(prev[key]),
      };
    });
    setDirty(true);
  };

  const handleToggleNonEffectiveWeek = (
    semester: 'Ganjil' | 'Genap',
    monthIndex: number,
    weekNum: number,
  ) => {
    updateSemesterConfig(semester, (cfg) => ({
      ...cfg,
      months: cfg.months.map((m) => {
        if (m.monthIndex !== monthIndex) return m;
        const set = new Set(m.nonEffectiveWeeks);
        const reasons = { ...m.nonEffectiveReasons };
        if (set.has(weekNum)) {
          set.delete(weekNum);
          delete reasons[String(weekNum)];
        } else {
          set.add(weekNum);
          if (!reasons[String(weekNum)]) {
            reasons[String(weekNum)] = 'Agenda Sekolah / Libur';
          }
        }
        return {
          ...m,
          nonEffectiveWeeks: Array.from(set).sort((a, b) => a - b),
          nonEffectiveReasons: reasons,
        };
      }),
    }));
  };

  const handleLoadKurikulumCpAtp = () => {
    const newItems = buildDefaultAtpFromKurikulum({
      subjectNama: draft.subjectNama,
      tingkat: draft.tingkat,
      ganjilConfig: draft.ganjilConfig,
      genapConfig: draft.genapConfig,
    });
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            cpSummary: buildCpSummaryText(prev.subjectNama),
            items: newItems,
          }
        : prev,
    );
    setDirty(true);
    onNotify(
      'success',
      `CP & ATP Kurikulum Merdeka (${draft.subjectNama} Kelas ${draft.tingkat}) dimuat dan disinkronkan ke Pekan Efektif.`,
    );
  };

  const handleDistributeToEffectiveWeeks = (targetSem?: 'Ganjil' | 'Genap') => {
    setDraft((prev) => {
      if (!prev) return prev;
      let nextItems = prev.items;
      if (!targetSem || targetSem === 'Ganjil') {
        nextItems = autoDistributePromesWeeks(nextItems, prev.ganjilConfig, 'Ganjil');
      }
      if (!targetSem || targetSem === 'Genap') {
        nextItems = autoDistributePromesWeeks(nextItems, prev.genapConfig, 'Genap');
      }
      return { ...prev, items: nextItems };
    });
    setDirty(true);
    onNotify(
      'success',
      targetSem
        ? `Alokasi JP Semester ${targetSem} berhasil didistribusikan ke pekan efektif.`
        : 'Seluruh JP Prota berhasil didistribusikan otomatis ke Pekan Efektif Ganjil & Genap.',
    );
  };

  const handleAddTpItem = (semester: 'Ganjil' | 'Genap') => {
    const semCode = semester === 'Ganjil' ? '1' : '2';
    const existingCount = draft.items.filter((i) => i.semester === semester).length;
    const newItem: ProtaAtpItem = {
      id: `tp_${draft.tingkat}_${semCode}_${Date.now().toString(36)}`,
      semester,
      kodeTp: `TP.${draft.tingkat}.${semCode}.${existingCount + 1}`,
      elemenCp: cpSpec.elemen[0]?.nama ?? 'Pemahaman Konsep',
      tujuanPembelajaran: '',
      materiPokok: '',
      alokasiJp: draft[semester === 'Ganjil' ? 'ganjilConfig' : 'genapConfig'].jpPerMinggu || 4,
      profilLulusan: cpSpec.defaultDpl,
      weekAllocations: {},
    };
    setDraft((prev) => (prev ? { ...prev, items: [...prev.items, newItem] } : prev));
    setDirty(true);
  };

  const handleMoveItem = (itemId: string, dir: -1 | 1) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const idx = prev.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.items.length) return prev;
      const next = [...prev.items];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, items: next };
    });
    setDirty(true);
  };

  const handleUpdateItem = (itemId: string, patch: Partial<ProtaAtpItem>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
      };
    });
    setDirty(true);
  };

  const handleRemoveItem = (itemId: string) => {
    setDraft((prev) =>
      prev ? { ...prev, items: prev.items.filter((i) => i.id !== itemId) } : prev,
    );
    setDirty(true);
  };

  const handleSetWeekCellJp = (itemId: string, weekKey: string, nextVal: number) => {
    const clean = Math.max(0, Math.min(16, Math.round(nextVal)));
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((it) => {
          if (it.id !== itemId) return it;
          const nextMap = { ...it.weekAllocations };
          if (clean <= 0) {
            delete nextMap[weekKey];
          } else {
            nextMap[weekKey] = clean;
          }
          return { ...it, weekAllocations: nextMap };
        }),
      };
    });
    setDirty(true);
  };

  const handleSaveCloud = async () => {
    if (draft.items.length === 0) {
      onNotify('error', 'Minimal harus ada 1 Tujuan Pembelajaran sebelum disimpan.');
      return;
    }
    const emptyTp = draft.items.some((i) => !i.tujuanPembelajaran.trim() || !i.materiPokok.trim());
    if (emptyTp) {
      onNotify('error', 'Lengkapi Materi Pokok dan Tujuan Pembelajaran pada setiap baris Prota.');
      return;
    }
    setSaving(true);
    try {
      const savedId = await onSavePlan({
        ...draft,
        ...(editingPlanId ? { id: editingPlanId } : {}),
      });
      setEditingPlanId(savedId);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const handleLoadArchivedPlan = (plan: ProtaPromesPlan) => {
    if (plan.subjectId !== selectedSubjectId) {
      onChangeSubject(plan.subjectId);
    }
    const canModify =
      currentUser.role === 'kurikulum' || plan.guruUid === currentUser.id;
    const subObj = db.subjects.find((s) => s.id === plan.subjectId);
    const masterDefault = subObj
      ? resolveMasterTeacherForSubject(subObj, plan.tingkat)
      : { nama: plan.guruNama, nip: plan.guruNip };
    setTingkat(plan.tingkat);
    setEditingPlanId(canModify ? plan.id : undefined);
    setDraft({
      subjectId: plan.subjectId,
      subjectNama: plan.subjectNama,
      tingkat: plan.tingkat,
      fase: plan.fase,
      tahunAjaran: plan.tahunAjaran,
      cpSummary: plan.cpSummary,
      ganjilConfig: plan.ganjilConfig,
      genapConfig: plan.genapConfig,
      items: plan.items,
      guruNama: canModify ? plan.guruNama : masterDefault.nama,
      guruNip: canModify ? plan.guruNip : masterDefault.nip,
    });
    setDirty(!canModify);
    onNotify(
      'info',
      canModify
        ? `Arsip ${plan.subjectNama} Kelas ${plan.tingkat} (${plan.tahunAjaran}) dimuat.`
        : `Arsip ${plan.subjectNama} Kelas ${plan.tingkat} dimuat sebagai template milik Anda (klik Simpan ke Cloud untuk menyimpan salinan Anda).`,
    );
  };

  const activePromesConfig =
    promesSemester === 'Ganjil' ? draft.ganjilConfig : draft.genapConfig;
  const promesCols = useMemo(
    () => getSemesterWeekColumns(activePromesConfig),
    [activePromesConfig],
  );
  const promesItems = useMemo(
    () => draft.items.filter((i) => i.semester === promesSemester),
    [draft.items, promesSemester],
  );

  const visibleProtaItems = useMemo(() => {
    if (protaFilterSem === 'ALL') return draft.items;
    return draft.items.filter((i) => i.semester === protaFilterSem);
  }, [draft.items, protaFilterSem]);

  const ganjilDiff = protaTotals.ganjil - ganjilStats.usableJp;
  const genapDiff = protaTotals.genap - genapStats.usableJp;

  const renderPekanEfektifCard = (semCfg: SemesterWeekConfig) => {
    const stats = semCfg.semester === 'Ganjil' ? ganjilStats : genapStats;
    const isGanjil = semCfg.semester === 'Ganjil';
    return (
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Semester {semCfg.semester} ({isGanjil ? 'Juli – Desember' : 'Januari – Juni'})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {stats.totalEffectiveWeeks} pekan efektif · {stats.totalEffectiveJp} JP total ·{' '}
              <span className="font-semibold text-teal-700">
                {stats.usableJp} JP inti tatap muka
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <span>JP/Minggu:</span>
              <input
                type="number"
                min={1}
                max={16}
                value={semCfg.jpPerMinggu}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(16, Number(e.target.value) || 1));
                  updateSemesterConfig(semCfg.semester, (prev) => ({
                    ...prev,
                    jpPerMinggu: val,
                  }));
                }}
                className="w-14 px-2 py-1 text-center font-semibold border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <span>Cadangan/Sumatif (JP):</span>
              <input
                type="number"
                min={0}
                max={60}
                value={semCfg.cadanganJp}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(60, Number(e.target.value) || 0));
                  updateSemesterConfig(semCfg.semester, (prev) => ({
                    ...prev,
                    cadanganJp: val,
                  }));
                }}
                className="w-16 px-2 py-1 text-center font-semibold border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <th className="px-3 py-2.5 text-left font-semibold w-28">Bulan</th>
                <th className="px-2 py-2.5 text-center font-semibold w-24">Jml Pekan</th>
                <th className="px-3 py-2.5 text-left font-semibold w-56">
                  Klik Pekan Tidak Efektif
                </th>
                <th className="px-2 py-2.5 text-center font-semibold w-20">Efektif</th>
                <th className="px-3 py-2.5 text-left font-semibold">
                  Keterangan Agenda / Libur
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {semCfg.months.map((m, idx) => {
                const mStat = stats.months[idx];
                const nonEffSet = new Set(m.nonEffectiveWeeks);
                const reasonText = (m.nonEffectiveWeeks ?? [])
                  .map((w) => {
                    const r = m.nonEffectiveReasons?.[String(w)];
                    return r ? `P${w}: ${r}` : `P${w}`;
                  })
                  .join('; ');
                return (
                  <tr key={m.monthIndex} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-semibold text-slate-800">{m.monthName}</td>
                    <td className="px-2 py-2.5 text-center">
                      <select
                        value={m.totalWeeks}
                        onChange={(e) => {
                          const total = Math.max(1, Math.min(5, Number(e.target.value) || 4));
                          updateSemesterConfig(semCfg.semester, (prev) => ({
                            ...prev,
                            months: prev.months.map((item) =>
                              item.monthIndex === m.monthIndex
                                ? {
                                    ...item,
                                    totalWeeks: total,
                                    nonEffectiveWeeks: item.nonEffectiveWeeks.filter(
                                      (w) => w <= total,
                                    ),
                                  }
                                : item,
                            ),
                          }));
                        }}
                        className="px-2 py-1 border border-slate-200 rounded-md bg-white font-medium tabular-nums"
                      >
                        <option value={4}>4 Pkn</option>
                        <option value={5}>5 Pkn</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1 flex-wrap">
                        {Array.from({ length: m.totalWeeks }, (_, wIdx) => wIdx + 1).map((wNum) => {
                          const isNonEff = nonEffSet.has(wNum);
                          return (
                            <button
                              key={wNum}
                              type="button"
                              onClick={() =>
                                handleToggleNonEffectiveWeek(semCfg.semester, m.monthIndex, wNum)
                              }
                              title={
                                isNonEff
                                  ? `Pekan ${wNum} Tidak Efektif (Klik untuk aktifkan)`
                                  : `Pekan ${wNum} Efektif (Klik untuk tandai libur/ujian)`
                              }
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors tabular-nums ${
                                isNonEff
                                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                                  : 'bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100'
                              }`}
                            >
                              P{wNum}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-center font-bold text-slate-900 tabular-nums">
                      {mStat.effectiveWeeks}
                    </td>
                    <td className="px-3 py-2.5">
                      {m.nonEffectiveWeeks.length === 0 ? (
                        <span className="text-slate-400">Semua pekan efektif KBM</span>
                      ) : (
                        <div className="space-y-1">
                          {m.nonEffectiveWeeks.map((w) => (
                            <div key={w} className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-amber-700 w-7 shrink-0 tabular-nums">
                                P{w}:
                              </span>
                              <input
                                type="text"
                                value={m.nonEffectiveReasons?.[String(w)] ?? ''}
                                placeholder="Mis. MPLS, STS, ASAS, Libur..."
                                maxLength={120}
                                onChange={(e) => {
                                  const txt = e.target.value;
                                  updateSemesterConfig(semCfg.semester, (prev) => ({
                                    ...prev,
                                    months: prev.months.map((item) =>
                                      item.monthIndex === m.monthIndex
                                        ? {
                                            ...item,
                                            nonEffectiveReasons: {
                                              ...item.nonEffectiveReasons,
                                              [String(w)]: txt,
                                            },
                                          }
                                        : item,
                                    ),
                                  }));
                                }}
                                className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md focus:border-teal-500 focus:outline-none"
                              />
                            </div>
                          ))}
                          <span className="sr-only">{reasonText}</span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-800">
                <td className="px-3 py-2.5">TOTAL</td>
                <td className="px-2 py-2.5 text-center tabular-nums">{stats.totalCalendarWeeks} Pkn</td>
                <td className="px-3 py-2.5 text-amber-800 tabular-nums">
                  {stats.totalNonEffectiveWeeks} Pkn Tidak Efektif
                </td>
                <td className="px-2 py-2.5 text-center text-teal-700 font-bold tabular-nums">
                  {stats.totalEffectiveWeeks}
                </td>
                <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                  {stats.totalEffectiveWeeks} Pkn × {semCfg.jpPerMinggu} JP = {stats.totalEffectiveJp} JP −{' '}
                  {stats.cadanganJp} JP cadangan ={' '}
                  <span className="font-bold text-slate-900">{stats.usableJp} JP Inti</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    );
  };

  const currentSubjectObj =
    db.subjects.find((s) => s.id === draft.subjectId) ?? activeSubject;
  const masterSubjectDefault = resolveMasterTeacherForSubject(
    currentSubjectObj,
    draft.tingkat,
  );
  const subjectScopedTeachers = masterTeachers.filter(
    (t) =>
      t.subjectIds.includes(draft.subjectId) ||
      normalizeTeacherName(t.nama) ===
        normalizeTeacherName(currentSubjectObj.guruPengampu),
  );
  const otherMasterTeachers = masterTeachers.filter(
    (t) => !subjectScopedTeachers.some((st) => st.key === t.key),
  );
  const matchedMasterKey =
    masterTeachers.find(
      (t) => t.key === normalizeTeacherName(draft.guruNama),
    )?.key ?? '';
  const teacherSelectValue = manualTeacherMode
    ? '__manual__'
    : matchedMasterKey || '__manual__';

  return (
    <>
    <div className="space-y-5 no-print">
      {/* Header & Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Pekan Efektif, Prota & Promes (Kurikulum Merdeka)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Terintegrasi otomatis dari rincian pekan efektif ke Program Tahunan, Program Semester,
              dan CP/ATP Fase D terbaru.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadKurikulumCpAtp}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Muat CP & ATP Terbaru</span>
            </button>
            <button
              type="button"
              onClick={handleSaveCloud}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-60 transition-colors whitespace-nowrap shadow-2xs"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{editingPlanId ? 'Simpan Perubahan' : 'Simpan ke Cloud'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPrintMode(
                  subTab === 'pekan_efektif'
                    ? 'pekan'
                    : subTab === 'prota'
                      ? 'prota'
                      : promesSemester === 'Genap'
                        ? 'promes_genap'
                        : 'promes_ganjil',
                );
                setShowPrintPreview(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shadow-2xs"
            >
              <Eye className="w-3.5 h-3.5 text-teal-700" />
              <span>Pratinjau & Cetak</span>
            </button>
            <button
              type="button"
              onClick={() => exportProtaPromesPdf(draft, db.config, 'all')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => exportProtaPromesDocx(draft, db.config)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Word</span>
            </button>
            <button
              type="button"
              onClick={() => exportProtaPromesExcel(draft, db.config)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {/* Selectors */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <label className="md:col-span-4 block">
            <span className="block text-[11px] font-semibold text-slate-500 mb-1">
              Mata Pelajaran
            </span>
            <select
              value={draft.subjectId}
              onChange={(e) => handleSelectSubjectOrGrade(e.target.value, tingkat)}
              className="w-full px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-500"
            >
              {currentUser.role === 'guru' &&
              assignedSubjects.length > 0 &&
              otherSchoolSubjects.length > 0 ? (
                <>
                  <optgroup label={`Mapel Tugas Anda (${assignedSubjects.length})`}>
                    {assignedSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama} ({s.kode})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={`Semua Mapel Sekolah (${otherSchoolSubjects.length})`}>
                    {otherSchoolSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama} ({s.kode})
                      </option>
                    ))}
                  </optgroup>
                </>
              ) : (
                selectableSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama} ({s.kode})
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="md:col-span-2 block">
            <span className="block text-[11px] font-semibold text-slate-500 mb-1">
              Kelas / Fase
            </span>
            <select
              value={tingkat}
              onChange={(e) =>
                handleSelectSubjectOrGrade(
                  draft.subjectId,
                  e.target.value as '7' | '8' | '9',
                )
              }
              className="w-full px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-500"
            >
              <option value="7">Kelas 7 (Fase D)</option>
              <option value="8">Kelas 8 (Fase D)</option>
              <option value="9">Kelas 9 (Fase D)</option>
            </select>
          </label>

          <div className="md:col-span-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="block text-[11px] font-semibold text-slate-500">
                Guru Pengampu Mapel (Master Data)
              </span>
              {normalizeTeacherName(draft.guruNama) !==
                normalizeTeacherName(masterSubjectDefault.nama) && (
                <button
                  type="button"
                  onClick={() => {
                    setManualTeacherMode(false);
                    setDraft((p) =>
                      p
                        ? {
                            ...p,
                            guruNama: masterSubjectDefault.nama,
                            guruNip: masterSubjectDefault.nip,
                          }
                        : p,
                    );
                    setDirty(true);
                  }}
                  className="text-[10px] font-semibold text-teal-700 hover:underline whitespace-nowrap"
                >
                  Sinkron Master
                </button>
              )}
            </div>
            <select
              value={teacherSelectValue}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__manual__') {
                  setManualTeacherMode(true);
                  return;
                }
                setManualTeacherMode(false);
                const chosen = masterTeachers.find((t) => t.key === val);
                if (chosen) {
                  setDraft((p) =>
                    p ? { ...p, guruNama: chosen.nama, guruNip: chosen.nip } : p,
                  );
                  setDirty(true);
                }
              }}
              className="w-full px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-500"
            >
              {subjectScopedTeachers.length > 0 && (
                <optgroup label="Pengampu Mapel Ini (Master Data)">
                  {subjectScopedTeachers.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.nama} ({t.badge})
                    </option>
                  ))}
                </optgroup>
              )}
              {otherMasterTeachers.length > 0 && (
                <optgroup label="Guru & Staff Lainnya (Master Data)">
                  {otherMasterTeachers.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.nama} ({t.badge})
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="__manual__">Input Nama Manual...</option>
            </select>
            {(manualTeacherMode || !matchedMasterKey) && (
              <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                <input
                  type="text"
                  value={draft.guruNama}
                  placeholder="Nama guru pengampu"
                  onChange={(e) => {
                    setDraft((p) => (p ? { ...p, guruNama: e.target.value } : p));
                    setDirty(true);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                />
                <input
                  type="text"
                  value={draft.guruNip}
                  placeholder="NIP (opsional)"
                  onChange={(e) => {
                    setDraft((p) => (p ? { ...p, guruNip: e.target.value } : p));
                    setDirty(true);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                />
              </div>
            )}
            {!manualTeacherMode && matchedMasterKey && (
              <p className="text-[11px] text-slate-500 mt-1 truncate tabular-nums">
                {draft.guruNip ? formatNipLabel(draft.guruNip) : 'NIP belum diisi di Master Data'} · Terhubung Master Data
              </p>
            )}
          </div>

          <div className="md:col-span-3">
            <span className="block text-[11px] font-semibold text-slate-500 mb-1">
              Arsip Tersimpan ({savedPlans.length})
            </span>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <FolderOpen className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                <select
                  value={editingPlanId ?? ''}
                  onChange={(e) => {
                    const target = savedPlans.find((p) => p.id === e.target.value);
                    if (target) handleLoadArchivedPlan(target);
                  }}
                  className="w-full pl-8 pr-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-500"
                >
                  <option value="">
                    {editingPlanId ? 'Pilih arsip lain...' : 'Draf baru (belum disimpan)'}
                  </option>
                  {savedPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.subjectNama} · Kls {p.tingkat} · {p.tahunAjaran}
                    </option>
                  ))}
                </select>
              </div>
              {editingPlanId && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(editingPlanId)}
                  title="Hapus arsip Prota/Promes dari cloud"
                  className="p-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Connected Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <p className="text-[11px] font-medium text-slate-500">Pekan Efektif</p>
            <p className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
              {ganjilStats.totalEffectiveWeeks} Pkn Ganjil · {genapStats.totalEffectiveWeeks} Pkn Genap
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <p className="text-[11px] font-medium text-slate-500">Target JP Inti Tatap Muka</p>
            <p className="text-sm font-bold text-teal-700 mt-0.5 tabular-nums">
              {ganjilStats.usableJp} JP Ganjil · {genapStats.usableJp} JP Genap
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <p className="text-[11px] font-medium text-slate-500">Alokasi JP di Prota</p>
            <p
              className={`text-sm font-bold mt-0.5 tabular-nums ${
                ganjilDiff === 0 && genapDiff === 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {protaTotals.ganjil} + {protaTotals.genap} = {protaTotals.total} JP
              {(ganjilDiff !== 0 || genapDiff !== 0) && (
                <span className="text-[11px] font-medium ml-1">
                  ({ganjilDiff !== 0 ? `Gjl ${ganjilDiff > 0 ? `+${ganjilDiff}` : ganjilDiff}` : ''}{' '}
                  {genapDiff !== 0 ? `Gnp ${genapDiff > 0 ? `+${genapDiff}` : genapDiff}` : ''})
                </span>
              )}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <p className="text-[11px] font-medium text-slate-500">Sinkronisasi Promes</p>
            <p
              className={`text-sm font-bold mt-0.5 tabular-nums ${
                protaTotals.mismatchedPromes === 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {protaTotals.mismatchedPromes === 0
                ? `Seluruh ${draft.items.length} TP selaras`
                : `${protaTotals.mismatchedPromes} TP belum sesuai pekan`}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <button
            type="button"
            onClick={() => setSubTab('pekan_efektif')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'pekan_efektif'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5" />
            <span>1. Pekan Efektif</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('prota')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'prota'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>2. Prota & CP/ATP ({draft.items.length} TP)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('promes')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'promes'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>3. Promes (Matriks Pekan)</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {dirty && (
            <span className="text-xs font-medium text-amber-700">
              Ada perubahan belum disimpan
            </span>
          )}
          <button
            type="button"
            onClick={() => handleDistributeToEffectiveWeeks()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 transition-colors whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Sinkronkan JP ke Pekan Efektif Promes</span>
          </button>
        </div>
      </div>

      {/* TAB 1: PEKAN EFEKTIF */}
      {subTab === 'pekan_efektif' && (
        <div className="space-y-5">
          <div className="bg-sky-50/80 border border-sky-200 rounded-xl px-4 py-3 text-xs text-sky-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              Klik tombol pekan (<strong>P1–P5</strong>) untuk menandai pekan tidak efektif (MPLS,
              STS, ASAS, libur semester). Perubahan otomatis mengunci pekan libur pada matriks{' '}
              <strong>Promes</strong> dan menghitung ulang target jam efektif <strong>Prota</strong>.
            </span>
          </div>
          {renderPekanEfektifCard(draft.ganjilConfig)}
          {renderPekanEfektifCard(draft.genapConfig)}
        </div>
      )}

      {/* TAB 2: PROTA & CP/ATP */}
      {subTab === 'prota' && (
        <div className="space-y-4">
          {/* Official CP Fase D Reference Box */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Capaian Pembelajaran (CP) {draft.fase} — {draft.subjectNama}
                </h3>
                <p className="text-[11px] text-slate-500">{cpSpec.referensiRegulasi}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCpDetail((v) => !v)}
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                {showCpDetail ? 'Sembunyikan CP' : 'Tampilkan CP'}
              </button>
            </div>
            {showCpDetail && (
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 bg-white">
                {cpSpec.elemen.map((el) => (
                  <div
                    key={el.nama}
                    className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/60"
                  >
                    <p className="text-xs font-bold text-teal-800">{el.nama}</p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{el.deskripsi}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Prota Toolbar */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(['ALL', 'Ganjil', 'Genap'] as const).map((semOpt) => (
                  <button
                    key={semOpt}
                    type="button"
                    onClick={() => setProtaFilterSem(semOpt)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      protaFilterSem === semOpt
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {semOpt === 'ALL' ? 'Semua Semester' : `Sem. ${semOpt}`}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddTpItem('Ganjil')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ TP Ganjil</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddTpItem('Genap')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ TP Genap</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="px-2 py-2.5 text-center font-semibold w-14">Urut</th>
                    <th className="px-2 py-2.5 text-center font-semibold w-24">Semester</th>
                    <th className="px-2 py-2.5 text-left font-semibold w-28">Kode TP</th>
                    <th className="px-2 py-2.5 text-left font-semibold w-40">Elemen CP</th>
                    <th className="px-3 py-2.5 text-left font-semibold">
                      Materi Pokok & Tujuan Pembelajaran (ATP)
                    </th>
                    <th className="px-2 py-2.5 text-center font-semibold w-20">Alokasi JP</th>
                    <th className="px-2 py-2.5 text-center font-semibold w-12">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleProtaItems.map((item) => (
                    <tr key={item.id} className="align-top hover:bg-slate-50/50">
                      <td className="px-2 py-2.5 text-center">
                        <div className="inline-flex flex-col gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveItem(item.id, -1)}
                            className="p-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-600"
                            title="Naik"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveItem(item.id, 1)}
                            className="p-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-600"
                            title="Turun"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <select
                          value={item.semester}
                          onChange={(e) =>
                            handleUpdateItem(item.id, {
                              semester: e.target.value as 'Ganjil' | 'Genap',
                            })
                          }
                          className={`w-full px-2 py-1.5 text-xs font-semibold rounded-lg border ${
                            item.semester === 'Ganjil'
                              ? 'bg-teal-50 border-teal-200 text-teal-800'
                              : 'bg-sky-50 border-sky-200 text-sky-800'
                          }`}
                        >
                          <option value="Ganjil">Ganjil</option>
                          <option value="Genap">Genap</option>
                        </select>
                      </td>
                      <td className="px-2 py-2.5">
                        <input
                          type="text"
                          value={item.kodeTp}
                          maxLength={40}
                          onChange={(e) => handleUpdateItem(item.id, { kodeTp: e.target.value })}
                          className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg"
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        <select
                          value={item.elemenCp}
                          onChange={(e) => handleUpdateItem(item.id, { elemenCp: e.target.value })}
                          className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          {cpSpec.elemen.map((el) => (
                            <option key={el.nama} value={el.nama}>
                              {el.nama}
                            </option>
                          ))}
                          {!cpSpec.elemen.some((el) => el.nama === item.elemenCp) &&
                            item.elemenCp && (
                              <option value={item.elemenCp}>{item.elemenCp}</option>
                            )}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 space-y-1.5">
                        <input
                          type="text"
                          value={item.materiPokok}
                          placeholder="Materi Pokok / Bab..."
                          maxLength={240}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { materiPokok: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-900 border border-slate-200 rounded-lg"
                        />
                        <textarea
                          rows={2}
                          value={item.tujuanPembelajaran}
                          placeholder="Rumusan Tujuan Pembelajaran (ATP)..."
                          maxLength={1000}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { tujuanPembelajaran: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs text-slate-700 border border-slate-200 rounded-lg resize-y"
                        />
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={item.alokasiJp}
                          onChange={(e) =>
                            handleUpdateItem(item.id, {
                              alokasiJp: Math.max(
                                1,
                                Math.min(60, Math.round(Number(e.target.value) || 1)),
                              ),
                            })
                          }
                          className="w-16 px-2 py-1.5 text-center font-bold border border-slate-300 rounded-lg tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                          title="Hapus baris TP"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PROMES */}
      {subTab === 'promes' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['Ganjil', 'Genap'] as const).map((sem) => (
                <button
                  key={sem}
                  type="button"
                  onClick={() => setPromesSemester(sem)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    promesSemester === sem
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Promes Sem. {sem}
                </button>
              ))}
              <span className="text-xs text-slate-500 ml-2 tabular-nums">
                Kapasitas: {activePromesConfig.jpPerMinggu} JP/pekan · Kolom kuning = pekan tidak
                efektif
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleDistributeToEffectiveWeeks(promesSemester)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Distribusi Otomatis Sem. {promesSemester}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <th rowSpan={2} className="px-2.5 py-2 text-left font-bold border-r border-slate-200 w-20">
                    Kode
                  </th>
                  <th rowSpan={2} className="px-3 py-2 text-left font-bold border-r border-slate-200 min-w-[240px]">
                    Materi Pokok & Tujuan Pembelajaran
                  </th>
                  <th rowSpan={2} className="px-2 py-2 text-center font-bold border-r border-slate-200 w-16">
                    Target / Isi
                  </th>
                  {activePromesConfig.months.map((m) => (
                    <th
                      key={m.monthIndex}
                      colSpan={m.totalWeeks}
                      className="px-2 py-1.5 text-center font-bold border-r border-slate-200"
                    >
                      {m.monthName}
                    </th>
                  ))}
                </tr>
                <tr className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                  {promesCols.map((col) => (
                    <th
                      key={col.key}
                      title={
                        col.isEffective
                          ? `${col.monthName} Pekan ${col.weekNum} (Efektif)`
                          : `${col.monthName} Pekan ${col.weekNum} TIDAK EFEKTIF: ${col.reason}`
                      }
                      className={`px-1 py-1 text-center font-semibold border-r border-slate-200 w-9 tabular-nums ${
                        col.isEffective ? '' : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {col.isEffective ? col.weekNum : 'X'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {promesItems.map((item) => {
                  const scheduled = getItemScheduledJp(item, activePromesConfig);
                  const matched = scheduled === item.alokasiJp;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/50">
                      <td className="px-2.5 py-2 font-bold text-slate-800 border-r border-slate-200">
                        {item.kodeTp}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200">
                        <p className="font-semibold text-slate-900 leading-snug">
                          {item.materiPokok}
                        </p>
                        <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                          {item.tujuanPembelajaran}
                        </p>
                      </td>
                      <td className="px-2 py-2 text-center border-r border-slate-200 tabular-nums">
                        <span
                          className={`font-bold ${
                            matched ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {scheduled}/{item.alokasiJp}
                        </span>
                      </td>
                      {promesCols.map((col) => {
                        if (!col.isEffective) {
                          return (
                            <td
                              key={col.key}
                              title={`Tidak Efektif: ${col.reason}`}
                              className="bg-amber-50/90 border-r border-slate-200 text-center text-amber-500 select-none"
                            >
                              —
                            </td>
                          );
                        }
                        const val = item.weekAllocations?.[col.key] ?? 0;
                        return (
                          <td
                            key={col.key}
                            className={`p-0.5 border-r border-slate-200 text-center ${
                              val > 0 ? 'bg-teal-50/90' : ''
                            }`}
                          >
                            <input
                              type="number"
                              min={0}
                              max={16}
                              value={val || ''}
                              placeholder="·"
                              onChange={(e) =>
                                handleSetWeekCellJp(
                                  item.id,
                                  col.key,
                                  Number(e.target.value) || 0,
                                )
                              }
                              className={`w-8 h-7 text-center text-[11px] rounded focus:outline-none focus:ring-1 focus:ring-teal-500 tabular-nums ${
                                val > 0
                                  ? 'bg-teal-100/80 font-bold text-teal-900'
                                  : 'bg-transparent text-slate-400'
                              }`}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-700">
                  <td colSpan={2} className="px-3 py-2 text-right border-r border-slate-200">
                    Total JP Terjadwal per Pekan (Maks {activePromesConfig.jpPerMinggu} JP):
                  </td>
                  <td className="px-2 py-2 text-center border-r border-slate-200 tabular-nums">
                    {promesItems.reduce((a, i) => a + i.alokasiJp, 0)}
                  </td>
                  {promesCols.map((col) => {
                    if (!col.isEffective) {
                      return (
                        <td
                          key={col.key}
                          className="px-1 py-2 text-center bg-amber-100/70 text-amber-800 border-r border-slate-200"
                        >
                          0
                        </td>
                      );
                    }
                    const sumWeek = promesItems.reduce(
                      (acc, it) => acc + (it.weekAllocations?.[col.key] ?? 0),
                      0,
                    );
                    const over = sumWeek > activePromesConfig.jpPerMinggu;
                    return (
                      <td
                        key={col.key}
                        className={`px-1 py-2 text-center border-r border-slate-200 tabular-nums ${
                          over
                            ? 'bg-rose-100 text-rose-700 font-bold'
                            : sumWeek > 0
                              ? 'text-teal-800 font-bold'
                              : 'text-slate-400'
                        }`}
                      >
                        {sumWeek}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

    </div>

      {/* Printable Content Helper (shared between PrintPreviewModal & print:block) */}
      {(() => {
        const renderPromesPrintable = (semCfg: SemesterWeekConfig, addPageBreak: boolean) => {
          const cols = getSemesterWeekColumns(semCfg);
          const semItems = draft.items.filter((i) => i.semester === semCfg.semester);
          return (
            <div key={semCfg.semester} className={`space-y-2 ${addPageBreak ? 'print:break-before-page pt-4 border-t border-dashed border-slate-300 print:border-0 print:pt-0' : ''}`}>
              <h3 className="text-center font-bold text-sm uppercase">
                Program Semester (Promes) {semCfg.semester} — {draft.subjectNama} Kelas {draft.tingkat}
              </h3>
              <p className="text-center text-[11px] text-slate-600">
                Alokasi: {semCfg.jpPerMinggu} JP/Minggu · Guru Pengampu: {draft.guruNama}
              </p>
              <table className="w-full text-[10px] border-collapse border border-slate-400">
                <thead>
                  <tr className="bg-slate-100">
                    <th rowSpan={2} className="border border-slate-400 px-1.5 py-1">Kode</th>
                    <th rowSpan={2} className="border border-slate-400 px-1.5 py-1 text-left">Materi / TP</th>
                    <th rowSpan={2} className="border border-slate-400 px-1.5 py-1">JP</th>
                    {semCfg.months.map((m) => (
                      <th key={m.monthIndex} colSpan={m.totalWeeks} className="border border-slate-400 px-1 py-0.5 text-center">
                        {m.monthName}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-50">
                    {cols.map((c) => (
                      <th key={c.key} className={`border border-slate-400 px-1 py-0.5 text-center ${c.isEffective ? '' : 'bg-amber-100'}`}>
                        {c.isEffective ? c.weekNum : 'X'}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {semItems.map((it) => (
                    <tr key={it.id}>
                      <td className="border border-slate-400 px-1.5 py-1 font-semibold">{it.kodeTp}</td>
                      <td className="border border-slate-400 px-1.5 py-1">
                        <strong>{it.materiPokok}</strong>
                        <div className="text-[9px] text-slate-600">{it.tujuanPembelajaran}</div>
                      </td>
                      <td className="border border-slate-400 px-1.5 py-1 text-center font-bold">{it.alokasiJp}</td>
                      {cols.map((c) => (
                        <td key={c.key} className={`border border-slate-400 px-1 py-0.5 text-center ${c.isEffective ? '' : 'bg-amber-100'}`}>
                          {c.isEffective ? (it.weekAllocations?.[c.key] || '') : '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        };

        const printableSheet = (
          <div className="space-y-6 text-slate-900">
            <KopSuratHeader
              config={db.config}
              extraLine={`${draft.subjectNama} · Kelas ${draft.tingkat} (${draft.fase}) · TA ${draft.tahunAjaran}`}
            />

            <table className="w-full text-[11px] border-collapse border border-slate-300">
              <tbody>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1 font-semibold bg-slate-50 w-36">Satuan Pendidikan</td>
                  <td className="border border-slate-300 px-2.5 py-1">{db.config.namaSekolah}</td>
                  <td className="border border-slate-300 px-2.5 py-1 font-semibold bg-slate-50 w-36">Mata Pelajaran</td>
                  <td className="border border-slate-300 px-2.5 py-1 font-semibold">{draft.subjectNama}</td>
                </tr>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1 font-semibold bg-slate-50">Kelas / Fase</td>
                  <td className="border border-slate-300 px-2.5 py-1">Kelas {draft.tingkat} ({draft.fase})</td>
                  <td className="border border-slate-300 px-2.5 py-1 font-semibold bg-slate-50">Guru Pengampu</td>
                  <td className="border border-slate-300 px-2.5 py-1">
                    {draft.guruNama}{draft.guruNip ? ` (${formatNipLabel(draft.guruNip)})` : ''}
                  </td>
                </tr>
              </tbody>
            </table>

            {(printMode === 'all' || printMode === 'pekan') && (
              <div className="space-y-4">
                <h3 className="text-center font-bold text-sm uppercase">
                  Rincian Pekan Efektif — {draft.subjectNama} Kelas {draft.tingkat}
                </h3>
                {[draft.ganjilConfig, draft.genapConfig].map((cfg) => {
                  const st = computeSemesterWeekStats(cfg);
                  return (
                    <table key={cfg.semester} className="w-full text-[11px] border-collapse border border-slate-400">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-400 px-2 py-1 text-left">
                            Bulan (Sem. {cfg.semester})
                          </th>
                          <th className="border border-slate-400 px-2 py-1 text-center">Pekan</th>
                          <th className="border border-slate-400 px-2 py-1 text-center">Tdk Efektif</th>
                          <th className="border border-slate-400 px-2 py-1 text-center">Efektif</th>
                          <th className="border border-slate-400 px-2 py-1 text-left">Keterangan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cfg.months.map((m, idx) => (
                          <tr key={m.monthIndex}>
                            <td className="border border-slate-400 px-2 py-1 font-semibold">{m.monthName}</td>
                            <td className="border border-slate-400 px-2 py-1 text-center">{st.months[idx].totalWeeks}</td>
                            <td className="border border-slate-400 px-2 py-1 text-center">{st.months[idx].nonEffectiveCount}</td>
                            <td className="border border-slate-400 px-2 py-1 text-center font-bold">{st.months[idx].effectiveWeeks}</td>
                            <td className="border border-slate-400 px-2 py-1">
                              {(m.nonEffectiveWeeks ?? [])
                                .map((w) => `P${w}: ${m.nonEffectiveReasons?.[String(w)] || 'Tidak Efektif'}`)
                                .join('; ') || '-'}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-bold">
                          <td className="border border-slate-400 px-2 py-1">TOTAL</td>
                          <td className="border border-slate-400 px-2 py-1 text-center">{st.totalCalendarWeeks}</td>
                          <td className="border border-slate-400 px-2 py-1 text-center">{st.totalNonEffectiveWeeks}</td>
                          <td className="border border-slate-400 px-2 py-1 text-center">{st.totalEffectiveWeeks}</td>
                          <td className="border border-slate-400 px-2 py-1">
                            {st.totalEffectiveJp} JP Total − {st.cadanganJp} JP Cadangan = {st.usableJp} JP Inti
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  );
                })}
              </div>
            )}

            {(printMode === 'all' || printMode === 'prota') && (
              <div className={`space-y-2 ${printMode === 'all' ? 'print:break-before-page pt-4 border-t border-dashed border-slate-300 print:border-0 print:pt-0' : ''}`}>
                <h3 className="text-center font-bold text-sm uppercase">
                  Program Tahunan (Prota) — {draft.subjectNama} Kelas {draft.tingkat}
                </h3>
                <table className="w-full text-[11px] border-collapse border border-slate-400">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-400 px-2 py-1">Sem</th>
                      <th className="border border-slate-400 px-2 py-1">Kode</th>
                      <th className="border border-slate-400 px-2 py-1">Elemen CP</th>
                      <th className="border border-slate-400 px-2 py-1 text-left">Materi & Tujuan Pembelajaran</th>
                      <th className="border border-slate-400 px-2 py-1">JP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.items.map((it) => (
                      <tr key={it.id}>
                        <td className="border border-slate-400 px-2 py-1 text-center">{it.semester}</td>
                        <td className="border border-slate-400 px-2 py-1 font-semibold">{it.kodeTp}</td>
                        <td className="border border-slate-400 px-2 py-1">{it.elemenCp}</td>
                        <td className="border border-slate-400 px-2 py-1">
                          <strong>{it.materiPokok}</strong>
                          <div>{it.tujuanPembelajaran}</div>
                        </td>
                        <td className="border border-slate-400 px-2 py-1 text-center font-bold">{it.alokasiJp}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(printMode === 'all' || printMode === 'promes' || printMode === 'promes_ganjil') &&
              renderPromesPrintable(draft.ganjilConfig, printMode === 'all')}

            {(printMode === 'all' || printMode === 'promes' || printMode === 'promes_genap') &&
              renderPromesPrintable(draft.genapConfig, printMode === 'all' || printMode === 'promes')}

            {/* Signature Block */}
            <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
              <div>
                <p>Mengetahui,</p>
                <p>Kepala Sekolah</p>
                <div className="h-14" />
                <p className="font-bold underline">{db.config.kepalaSekolah || '-'}</p>
                <p>{formatNipLabel(db.config.nipKepalaSekolah)}</p>
              </div>
              <div>
                <p>{`${db.config.kota ? `${db.config.kota}, ` : ''}${formatPrintDateDMY()}`}</p>
                <p>Guru Mata Pelajaran</p>
                <div className="h-14" />
                <p className="font-bold underline">{draft.guruNama || '-'}</p>
                <p>{formatNipLabel(draft.guruNip)}</p>
              </div>
            </div>
          </div>
        );

        const previewModes: Array<{ id: ProtaPromesExportMode; label: string }> = [
          { id: 'all', label: 'Lengkap (Semua)' },
          { id: 'pekan', label: 'Pekan Efektif' },
          { id: 'prota', label: 'Prota' },
          { id: 'promes_ganjil', label: 'Promes Ganjil' },
          { id: 'promes_genap', label: 'Promes Genap' },
        ];

        return (
          <>
            <PrintPreviewModal
              open={showPrintPreview}
              title={`Pratinjau Cetak — ${draft.subjectNama} Kelas ${draft.tingkat}`}
              subtitle={`${db.config.namaSekolah} · Pengampu: ${draft.guruNama} · TA ${draft.tahunAjaran}`}
              paperOrientation={
                printMode === 'prota' || printMode === 'pekan' ? 'portrait' : 'landscape'
              }
              onClose={() => setShowPrintPreview(false)}
              onPrintNow={() => window.print()}
              onDownloadPdf={() => exportProtaPromesPdf(draft, db.config, printMode)}
            >
              <div className="no-print mb-5 pb-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">
                  Pilih Lembar Pratinjau:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {previewModes.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPrintMode(pm.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                        printMode === pm.id
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>
              </div>
              {printableSheet}
            </PrintPreviewModal>
            <div className="hidden print:block">{printableSheet}</div>
          </>
        );
      })()}

      {/* Delete Confirmation */}
      {confirmDeleteId && (
        <ConfirmDialog
          open={Boolean(confirmDeleteId)}
          title="Hapus Arsip Prota & Promes?"
          message="Dokumen Prota & Promes yang dipilih akan dihapus permanen dari penyimpanan cloud sekolah."
          confirmLabel="Ya, Hapus"
          danger
          onCancel={() => setConfirmDeleteId(null)}
          onConfirm={async () => {
            const targetId = confirmDeleteId;
            setConfirmDeleteId(null);
            await onDeletePlan(targetId);
            setEditingPlanId(undefined);
            setDirty(true);
          }}
        />
      )}
    </>
  );
}
