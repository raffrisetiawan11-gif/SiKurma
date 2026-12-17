import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  Wand2,
} from 'lucide-react';
import type {
  DatabaseState,
  RoleMode,
  SchoolTimetable,
  TimetableBreakPlacement,
  TimetableBreakRule,
  TimetableSlotEntry,
  TimetableSubjectLoad,
  TimetableTeacherUnavailable,
  UserAccount,
  WeekdayName,
} from '../types/curriculum.ts';
import { buildMasterTeacherOptions, normalizeNipValue, normalizeTeacherName } from '../utils/teacherDirectory.ts';
import {
  ALL_WEEKDAYS,
  type UnplacedBlockReport,
  analyzeTimetable,
  buildDayTimeline,
  buildPeriodTimeLookup,
  generateConflictFreeTimetable,
  getBreakAfterPeriod,
  getBreaksForDay,
  getTeachingPeriodsForDay,
  isTeacherUnavailableAt,
  normalizeTimetableForDb,
  sortClassesNatural,
  suggestSubjectWeeklyJp,
} from '../utils/timetableScheduler.ts';
import {
  exportTimetableDocx,
  exportTimetableExcel,
  exportTimetablePdf,
} from '../utils/timetableExport.ts';
import { KopSuratHeader } from './KopSuratHeader.tsx';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

interface JadwalPelajaranViewProps {
  db: DatabaseState;
  roleMode: RoleMode;
  currentUser: UserAccount;
  selectedClassId: string;
  onChangeClass: (classId: string) => void;
  onSaveTimetable: (timetable: SchoolTimetable) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type InnerTab = 'schedule_grid' | 'teacher_view' | 'time_settings' | 'loads_teachers';

const SUBJECT_COLOR_PALETTES = [
  'bg-teal-50 border-teal-200 text-teal-900',
  'bg-sky-50 border-sky-200 text-sky-900',
  'bg-indigo-50 border-indigo-200 text-indigo-900',
  'bg-amber-50 border-amber-200 text-amber-900',
  'bg-emerald-50 border-emerald-200 text-emerald-900',
  'bg-violet-50 border-violet-200 text-violet-900',
  'bg-cyan-50 border-cyan-200 text-cyan-900',
  'bg-rose-50 border-rose-200 text-rose-900',
];

export function JadwalPelajaranView({
  db,
  roleMode,
  currentUser,
  selectedClassId,
  onChangeClass,
  onSaveTimetable,
  onNotify,
}: JadwalPelajaranViewProps) {
  const canEdit = roleMode === 'kurikulum' && currentUser.role === 'kurikulum';
  const orderedClasses = useMemo(() => sortClassesNatural(db.classes), [db.classes]);
  const masterTeachers = useMemo(() => buildMasterTeacherOptions(db), [db]);

  const [draft, setDraft] = useState<SchoolTimetable>(() =>
    normalizeTimetableForDb(db.timetable, db),
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [seedCounter, setSeedCounter] = useState(0);
  const [unplacedReport, setUnplacedReport] = useState<UnplacedBlockReport[]>([]);

  const [innerTab, setInnerTab] = useState<InnerTab>(() =>
    canEdit ? 'schedule_grid' : 'schedule_grid',
  );
  const [gridViewMode, setGridViewMode] = useState<'per_class' | 'all_classes'>('per_class');
  const [matrixDay, setMatrixDay] = useState<WeekdayName>('Senin');
  const [previewBellDay, setPreviewBellDay] = useState<WeekdayName>('Senin');

  const activeClassId = useMemo(() => {
    if (orderedClasses.some((c) => c.id === selectedClassId)) return selectedClassId;
    if (currentUser.waliClassId && orderedClasses.some((c) => c.id === currentUser.waliClassId)) {
      return currentUser.waliClassId;
    }
    return orderedClasses[0]?.id ?? '';
  }, [orderedClasses, selectedClassId, currentUser.waliClassId]);

  const [loadsClassId, setLoadsClassId] = useState<string>(activeClassId);
  const [selectedTeacherKey, setSelectedTeacherKey] = useState<string>(() =>
    normalizeTeacherName(currentUser.nama),
  );

  // Sync draft with cloud updates when user has no unsaved edits
  useEffect(() => {
    if (!isDirty) {
      setDraft(normalizeTimetableForDb(db.timetable, db));
    }
  }, [db, isDirty]);

  useEffect(() => {
    if (!orderedClasses.some((c) => c.id === loadsClassId)) {
      setLoadsClassId(activeClassId || orderedClasses[0]?.id || '');
    }
  }, [orderedClasses, loadsClassId, activeClassId]);

  useEffect(() => {
    if (!canEdit) {
      if (innerTab === 'time_settings' || innerTab === 'loads_teachers') {
        setInnerTab('schedule_grid');
      }
      setCellModal(null);
      setClearConfirmOpen(false);
    }
  }, [canEdit, innerTab]);

  const hasPublishedSchedule = Boolean(db.timetable && draft.slots.length > 0);

  useEffect(() => {
    if (!draft.days.includes(matrixDay) && draft.days.length > 0) {
      setMatrixDay(draft.days[0]);
    }
    if (!draft.days.includes(previewBellDay) && draft.days.length > 0) {
      setPreviewBellDay(draft.days[0]);
    }
  }, [draft.days, matrixDay, previewBellDay]);

  const analysis = useMemo(() => analyzeTimetable(draft, db), [draft, db]);

  const visibleTeachers = useMemo(
    () =>
      canEdit
        ? analysis.teacherWorkloads
        : analysis.teacherWorkloads.filter((t) => t.scheduledJp > 0),
    [canEdit, analysis.teacherWorkloads],
  );

  useEffect(() => {
    if (visibleTeachers.length === 0) return;
    if (!visibleTeachers.some((t) => t.teacherKey === selectedTeacherKey)) {
      const ownKey = normalizeTeacherName(currentUser.nama);
      const matchOwn = visibleTeachers.find((t) => t.teacherKey === ownKey);
      setSelectedTeacherKey(matchOwn?.teacherKey ?? visibleTeachers[0].teacherKey);
    }
  }, [visibleTeachers, selectedTeacherKey, currentUser.nama]);

  const subjectPaletteMap = useMemo(() => {
    const map = new Map<string, string>();
    db.subjects.forEach((s, idx) => {
      map.set(s.id, SUBJECT_COLOR_PALETTES[idx % SUBJECT_COLOR_PALETTES.length]);
    });
    return map;
  }, [db.subjects]);

  const conflictSlotIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of analysis.conflicts) {
      for (const id of c.slotIds) set.add(id);
    }
    return set;
  }, [analysis.conflicts]);

  const weeklyCapacity = useMemo(
    () =>
      draft.days.reduce(
        (sum, day) => sum + getTeachingPeriodsForDay(day, draft).length,
        0,
      ),
    [draft],
  );

  // Unified grid rows for Per-Class & Per-Teacher display
  const unifiedRows = useMemo(() => {
    const maxP = Math.max(
      1,
      ...draft.days.map((d) => Number(draft.dayPeriodCounts?.[d] ?? 0)),
    );
    const rows: Array<{
      key: string;
      kind: 'period' | 'break';
      periodNumber?: number;
      label: string;
      timeByDay: Map<WeekdayName, { timeLabel: string; isTeachingSlot: boolean; breakLabel?: string }>;
    }> = [];

    const beforeOneLabels = new Set<string>();
    for (const d of draft.days) {
      for (const br of getBreaksForDay(d, draft.breaks)) {
        if (!br.replacesTeachingPeriod && br.placement === 'before_period' && br.periodNumber === 1) {
          beforeOneLabels.add(br.label);
        }
      }
    }
    for (const label of beforeOneLabels) {
      const timeByDay = new Map<
        WeekdayName,
        { timeLabel: string; isTeachingSlot: boolean; breakLabel?: string }
      >();
      for (const d of draft.days) {
        const tl = buildDayTimeline(d, draft);
        const item = tl.find((x) => x.kind === 'break' && x.breakRule?.label === label);
        if (item) {
          timeByDay.set(d, {
            timeLabel: item.timeLabel,
            isTeachingSlot: false,
            breakLabel: label,
          });
        }
      }
      rows.push({ key: `brk-before-${label}`, kind: 'break', label, timeByDay });
    }

    for (let p = 1; p <= maxP; p++) {
      const timeByDay = new Map<
        WeekdayName,
        { timeLabel: string; isTeachingSlot: boolean; breakLabel?: string }
      >();
      for (const d of draft.days) {
        const item = buildPeriodTimeLookup(d, draft).get(p);
        if (item) {
          timeByDay.set(d, {
            timeLabel: item.timeLabel,
            isTeachingSlot: item.isTeachingSlot,
            breakLabel: item.breakRule?.label,
          });
        }
      }
      rows.push({
        key: `period-${p}`,
        kind: 'period',
        periodNumber: p,
        label: `Jam ke-${p}`,
        timeByDay,
      });

      const afterLabels = new Set<string>();
      for (const d of draft.days) {
        for (const br of getBreakAfterPeriod(d, p, draft.breaks)) {
          afterLabels.add(br.label);
        }
      }
      for (const label of afterLabels) {
        const breakMap = new Map<
          WeekdayName,
          { timeLabel: string; isTeachingSlot: boolean; breakLabel?: string }
        >();
        for (const d of draft.days) {
          const tl = buildDayTimeline(d, draft);
          const item = tl.find(
            (x) =>
              x.kind === 'break' &&
              x.breakRule?.label === label &&
              x.breakRule?.placement === 'after_period' &&
              x.breakRule?.periodNumber === p,
          );
          if (item) {
            breakMap.set(d, {
              timeLabel: item.timeLabel,
              isTeachingSlot: false,
              breakLabel: label,
            });
          }
        }
        rows.push({
          key: `brk-after-${p}-${label}`,
          kind: 'break',
          label,
          timeByDay: breakMap,
        });
      }
    }

    return rows;
  }, [draft]);

  // Cell editor modal state
  const [cellModal, setCellModal] = useState<{
    classId: string;
    day: WeekdayName;
    period: number;
  } | null>(null);
  const [cellSubjectId, setCellSubjectId] = useState('');
  const [cellTeacherName, setCellTeacherName] = useState('');
  const [cellTeacherNip, setCellTeacherNip] = useState('');
  const [cellLocked, setCellLocked] = useState(false);

  // Confirm dialogs
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  // Teacher unavailable form
  const [unavTeacherName, setUnavTeacherName] = useState('');
  const [unavDay, setUnavDay] = useState<WeekdayName>('Senin');
  const [unavPeriod, setUnavPeriod] = useState<number>(0);

  // Print preview modal
  const [printPreviewMode, setPrintPreviewMode] = useState<'class' | 'teacher' | null>(null);

  const updateDraft = (updater: (prev: SchoolTimetable) => SchoolTimetable) => {
    if (!canEdit) return;
    setDraft((prev) => updater(prev));
    setIsDirty(true);
  };

  const handleGenerateSchedule = (preserveLocked: boolean) => {
    if (!canEdit) return;
    if (orderedClasses.length === 0 || db.subjects.length === 0) {
      onNotify('error', 'Pastikan data kelas dan mata pelajaran sudah terisi di Master Data.');
      return;
    }
    const hasLoads = draft.loads.some((l) => l.jpPerMinggu > 0);
    if (!hasLoads) {
      onNotify('error', 'Atur jumlah JP per minggu minimal untuk 1 mata pelajaran terlebih dahulu.');
      setInnerTab('loads_teachers');
      return;
    }

    setGenerating(true);
    try {
      const nextSeed = seedCounter + 1;
      setSeedCounter(nextSeed);
      const res = generateConflictFreeTimetable(draft, db, {
        preserveLocked,
        seedOffset: nextSeed,
      });
      setDraft((prev) => ({
        ...prev,
        slots: res.slots,
      }));
      setIsDirty(true);
      setUnplacedReport(res.unplaced);

      if (res.unplaced.length === 0) {
        onNotify(
          'success',
          `Jadwal anti-bentrok selesai disusun (${res.slots.length} JP terjadwal, 0 bentrok dalam ${res.durationMs} ms). Jangan lupa klik Simpan ke Cloud.`,
        );
      } else {
        const missingTotal = res.unplaced.reduce((s, u) => s + u.missingJp, 0);
        onNotify(
          'info',
          `Jadwal disusun tanpa bentrok, namun ${missingTotal} JP belum mendapat slot kosong yang sesuai.`,
        );
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveToCloud = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      await onSaveTimetable(draft);
      setIsDirty(false);
      onNotify('success', 'Jadwal pelajaran & aturan waktu berhasil disimpan ke Cloud.');
    } catch {
      // toast handled by App runMutation
    } finally {
      setSaving(false);
    }
  };

  const openCellEditor = (classId: string, day: WeekdayName, period: number) => {
    if (!canEdit) return;
    const existing = draft.slots.find(
      (s) => s.classId === classId && s.day === day && s.period === period,
    );
    if (existing) {
      setCellSubjectId(existing.subjectId);
      setCellTeacherName(existing.teacherName);
      setCellTeacherNip(existing.teacherNip);
      setCellLocked(Boolean(existing.locked));
    } else {
      const firstSub = db.subjects[0];
      const matchedLoad = firstSub
        ? draft.loads.find((l) => l.classId === classId && l.subjectId === firstSub.id)
        : undefined;
      setCellSubjectId(firstSub?.id ?? '');
      setCellTeacherName(matchedLoad?.teacherName || firstSub?.guruPengampu || '');
      setCellTeacherNip(matchedLoad?.teacherNip || firstSub?.nipGuru || '');
      setCellLocked(false);
    }
    setCellModal({ classId, day, period });
  };

  const handleChangeModalSubject = (subId: string) => {
    setCellSubjectId(subId);
    if (!cellModal) return;
    const sub = db.subjects.find((s) => s.id === subId);
    const load = draft.loads.find(
      (l) => l.classId === cellModal.classId && l.subjectId === subId,
    );
    setCellTeacherName(load?.teacherName || sub?.guruPengampu || '');
    setCellTeacherNip(load?.teacherNip || sub?.nipGuru || '');
  };

  const busyTeachersAtModalSlot = useMemo(() => {
    const map = new Map<string, { className: string; subjectKode: string }>();
    if (!cellModal) return map;
    for (const s of draft.slots) {
      if (
        s.day === cellModal.day &&
        s.period === cellModal.period &&
        s.classId !== cellModal.classId
      ) {
        const key = normalizeTeacherName(s.teacherName);
        if (key) {
          const clsName = orderedClasses.find((c) => c.id === s.classId)?.nama ?? s.classId;
          map.set(key, { className: clsName, subjectKode: s.subjectKode });
        }
      }
    }
    return map;
  }, [cellModal, draft.slots, orderedClasses]);

  const handleSaveCellModal = () => {
    if (!cellModal) return;
    const sub = db.subjects.find((s) => s.id === cellSubjectId);
    if (!sub) return;
    const tName = cellTeacherName.trim() || sub.guruPengampu || '-';
    const tKey = normalizeTeacherName(tName);
    const clash = tKey ? busyTeachersAtModalSlot.get(tKey) : undefined;
    const unav = isTeacherUnavailableAt(
      draft.unavailable,
      tName,
      cellModal.day,
      cellModal.period,
    );

    const newSlot: TimetableSlotEntry = {
      id: `${cellModal.classId}__${cellModal.day}__${cellModal.period}`,
      classId: cellModal.classId,
      day: cellModal.day,
      period: cellModal.period,
      subjectId: sub.id,
      subjectKode: sub.kode || sub.nama.slice(0, 4).toUpperCase(),
      subjectNama: sub.nama,
      teacherName: tName,
      teacherNip: normalizeNipValue(cellTeacherNip || sub.nipGuru),
      locked: cellLocked,
    };

    updateDraft((prev) => ({
      ...prev,
      slots: [
        ...prev.slots.filter(
          (s) =>
            !(
              s.classId === cellModal.classId &&
              s.day === cellModal.day &&
              s.period === cellModal.period
            ),
        ),
        newSlot,
      ],
    }));
    setCellModal(null);

    if (clash) {
      onNotify(
        'info',
        `Slot disimpan, namun ${tName} juga mengajar di Kelas ${clash.className} pada jam yang sama.`,
      );
    } else if (unav) {
      onNotify(
        'info',
        `Slot disimpan, namun ${tName} tercatat berhalangan pada waktu tersebut.`,
      );
    }
  };

  const handleClearCellModal = () => {
    if (!cellModal) return;
    updateDraft((prev) => ({
      ...prev,
      slots: prev.slots.filter(
        (s) =>
          !(
            s.classId === cellModal.classId &&
            s.day === cellModal.day &&
            s.period === cellModal.period
          ),
      ),
    }));
    setCellModal(null);
  };

  const toggleSlotLock = (slot: TimetableSlotEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canEdit) return;
    updateDraft((prev) => ({
      ...prev,
      slots: prev.slots.map((s) =>
        s.id === slot.id ? { ...s, locked: !s.locked } : s,
      ),
    }));
  };

  // Loads handlers
  const handleUpdateLoad = (
    classId: string,
    subjectId: string,
    patch: Partial<TimetableSubjectLoad>,
  ) => {
    updateDraft((prev) => {
      const idx = prev.loads.findIndex(
        (l) => l.classId === classId && l.subjectId === subjectId,
      );
      if (idx === -1) {
        const sub = db.subjects.find((s) => s.id === subjectId);
        return {
          ...prev,
          loads: [
            ...prev.loads,
            {
              id: `${classId}__${subjectId}`,
              classId,
              subjectId,
              jpPerMinggu: 2,
              teacherName: sub?.guruPengampu || '-',
              teacherNip: sub?.nipGuru || '',
              maxConsecutiveJp: 2,
              ...patch,
            },
          ],
        };
      }
      const next = [...prev.loads];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, loads: next };
    });
  };

  const handleApplyJpPresetToClass = (targetClassIds: string[]) => {
    updateDraft((prev) => {
      const updated = prev.loads.map((l) => {
        if (!targetClassIds.includes(l.classId)) return l;
        const sub = db.subjects.find((s) => s.id === l.subjectId);
        if (!sub) return l;
        const sug = suggestSubjectWeeklyJp(sub);
        return {
          ...l,
          jpPerMinggu: sug.jpPerMinggu,
          maxConsecutiveJp: sug.maxConsecutiveJp,
        };
      });
      return { ...prev, loads: updated };
    });
    onNotify('success', 'Standar JP Kurikulum Merdeka diterapkan.');
  };

  const handleCopyLoadsToTingkat = () => {
    const sourceCls = orderedClasses.find((c) => c.id === loadsClassId);
    if (!sourceCls) return;
    const peerIds = orderedClasses
      .filter((c) => c.tingkat === sourceCls.tingkat && c.id !== sourceCls.id)
      .map((c) => c.id);
    if (peerIds.length === 0) {
      onNotify('info', `Tidak ada kelas paralel lain di tingkat ${sourceCls.tingkat}.`);
      return;
    }

    const sourceBySub = new Map(
      draft.loads
        .filter((l) => l.classId === sourceCls.id)
        .map((l) => [l.subjectId, l]),
    );

    updateDraft((prev) => {
      const nextLoads = prev.loads.map((l) => {
        if (!peerIds.includes(l.classId)) return l;
        const src = sourceBySub.get(l.subjectId);
        if (!src) return l;
        return {
          ...l,
          jpPerMinggu: src.jpPerMinggu,
          maxConsecutiveJp: src.maxConsecutiveJp,
          teacherName: src.teacherName,
          teacherNip: src.teacherNip,
        };
      });
      return { ...prev, loads: nextLoads };
    });
    onNotify(
      'success',
      `Pengaturan JP & guru pengampu Kelas ${sourceCls.nama} disalin ke ${peerIds.length} kelas tingkat ${sourceCls.tingkat}.`,
    );
  };

  // Breaks handlers
  const handleToggleDay = (day: WeekdayName) => {
    updateDraft((prev) => {
      const active = prev.days.includes(day);
      if (active && prev.days.length <= 1) {
        onNotify('error', 'Minimal harus ada 1 hari sekolah aktif.');
        return prev;
      }
      const nextDays = active
        ? prev.days.filter((d) => d !== day)
        : ALL_WEEKDAYS.filter((d) => prev.days.includes(d) || d === day);
      const nextCounts = { ...prev.dayPeriodCounts };
      if (!active && (!nextCounts[day] || nextCounts[day] === 0)) {
        nextCounts[day] = 6;
      }
      return { ...prev, days: nextDays, dayPeriodCounts: nextCounts };
    });
  };

  const handleAddBreak = (preset?: Partial<TimetableBreakRule>) => {
    updateDraft((prev) => ({
      ...prev,
      breaks: [
        ...prev.breaks,
        {
          id: `brk-${Date.now().toString(36)}`,
          label: preset?.label ?? 'Istirahat Tambahan',
          days: preset?.days ?? [...prev.days],
          placement: preset?.placement ?? 'after_period',
          periodNumber: preset?.periodNumber ?? 4,
          durationMinutes: preset?.durationMinutes ?? 15,
          replacesTeachingPeriod: Boolean(preset?.replacesTeachingPeriod),
        },
      ],
    }));
  };

  const handleUpdateBreak = (id: string, patch: Partial<TimetableBreakRule>) => {
    updateDraft((prev) => ({
      ...prev,
      breaks: prev.breaks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  };

  const handleDeleteBreak = (id: string) => {
    updateDraft((prev) => ({
      ...prev,
      breaks: prev.breaks.filter((b) => b.id !== id),
    }));
  };

  const handleAddUnavailable = () => {
    const cleanName = unavTeacherName.trim();
    const key = normalizeTeacherName(cleanName);
    if (!key) {
      onNotify('error', 'Pilih guru yang akan diatur jadwal berhalangannya.');
      return;
    }
    const exists = draft.unavailable.some(
      (u) => u.teacherKey === key && u.day === unavDay && u.period === unavPeriod,
    );
    if (exists) {
      onNotify('info', 'Aturan ketersediaan tersebut sudah tercatat.');
      return;
    }
    const item: TimetableTeacherUnavailable = {
      id: `unav-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      teacherKey: key,
      teacherName: cleanName,
      day: unavDay,
      period: unavPeriod,
    };
    updateDraft((prev) => ({
      ...prev,
      unavailable: [...prev.unavailable, item],
    }));
  };

  const handlePrintNow = () => {
    try {
      window.print();
    } catch {
      if (printPreviewMode === 'teacher') {
        exportTimetablePdf(draft, db, { mode: 'teacher', teacherKey: selectedTeacherKey });
      } else {
        exportTimetablePdf(draft, db, { mode: 'class', classId: activeClassId });
      }
    }
  };

  const selectedClass = orderedClasses.find((c) => c.id === activeClassId);
  const selectedTeacher =
    visibleTeachers.find((t) => t.teacherKey === selectedTeacherKey) ??
    visibleTeachers[0];
  const loadsClass = orderedClasses.find((c) => c.id === loadsClassId);

  const loadsForActiveClass = useMemo(() => {
    if (!loadsClassId) return [];
    return db.subjects.map((sub) => {
      const existing = draft.loads.find(
        (l) => l.classId === loadsClassId && l.subjectId === sub.id,
      );
      return {
        subject: sub,
        load:
          existing ?? {
            id: `${loadsClassId}__${sub.id}`,
            classId: loadsClassId,
            subjectId: sub.id,
            jpPerMinggu: 0,
            teacherName: sub.guruPengampu,
            teacherNip: sub.nipGuru,
            maxConsecutiveJp: 2,
          },
      };
    });
  }, [db.subjects, draft.loads, loadsClassId]);

  const loadsClassTotalJp = useMemo(
    () => loadsForActiveClass.reduce((s, item) => s + item.load.jpPerMinggu, 0),
    [loadsForActiveClass],
  );

  // Printable sheet renderer (shared by PrintPreviewModal and hidden print view)
  const renderPrintableSchedule = (mode: 'class' | 'teacher') => {
    const classMap = new Map(db.classes.map((c) => [c.id, c]));
    return (
      <div className="space-y-4 text-slate-900">
        <KopSuratHeader
          config={db.config}
          compact
          extraLine={`Jadwal Pelajaran · Semester ${db.config.semester} TA ${db.config.tahunAjaran}`}
        />

        <div className="text-center space-y-0.5">
          <h3 className="text-base font-bold uppercase tracking-tight">
            {mode === 'teacher'
              ? 'JADWAL MENGAJAR GURU'
              : `JADWAL PELAJARAN KELAS ${(selectedClass?.nama || '-').toUpperCase()}`}
          </h3>
          <p className="text-xs text-slate-600">
            {mode === 'teacher' && selectedTeacher
              ? `${selectedTeacher.teacherName}${selectedTeacher.teacherNip ? ` · NIP. ${selectedTeacher.teacherNip}` : ''} · Total ${selectedTeacher.scheduledJp} JP/Minggu`
              : `Wali Kelas: ${selectedClass?.waliKelas || '-'} · Tahun Ajaran ${db.config.tahunAjaran} (${db.config.semester})`}
          </p>
        </div>

        <table className="w-full border-collapse border border-slate-800 text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-800 px-2 py-1.5 w-20 text-center font-bold">
                Jam
              </th>
              {draft.days.map((day) => (
                <th
                  key={day}
                  className="border border-slate-800 px-2 py-1.5 text-center font-bold"
                >
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {unifiedRows.map((row) => {
              if (row.kind === 'break') {
                return (
                  <tr key={row.key} className="bg-amber-50">
                    <td className="border border-slate-800 px-2 py-1 text-center font-semibold text-amber-900">
                      {row.label}
                    </td>
                    {draft.days.map((day) => {
                      const info = row.timeByDay.get(day);
                      return (
                        <td
                          key={day}
                          className="border border-slate-800 px-2 py-1 text-center text-amber-900 font-medium"
                        >
                          {info ? `${row.label} (${info.timeLabel})` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                );
              }
              const pNum = row.periodNumber!;
              return (
                <tr key={row.key}>
                  <td className="border border-slate-800 px-2 py-1.5 text-center font-semibold bg-slate-50 tabular-nums">
                    Jam {pNum}
                  </td>
                  {draft.days.map((day) => {
                    const maxP = Number(draft.dayPeriodCounts?.[day] ?? 0);
                    if (pNum > maxP) {
                      return (
                        <td
                          key={day}
                          className="border border-slate-800 px-2 py-1.5 text-center text-slate-400"
                        >
                          —
                        </td>
                      );
                    }
                    const info = row.timeByDay.get(day);
                    if (info && !info.isTeachingSlot) {
                      return (
                        <td
                          key={day}
                          className="border border-slate-800 px-2 py-1.5 text-center bg-amber-50 font-semibold text-amber-900"
                        >
                          <div>{info.breakLabel || 'Kegiatan'}</div>
                          <div className="text-[10px] font-normal tabular-nums">{info.timeLabel}</div>
                        </td>
                      );
                    }
                    if (mode === 'teacher' && selectedTeacher) {
                      const matched = draft.slots.filter(
                        (s) =>
                          normalizeTeacherName(s.teacherName) === selectedTeacher.teacherKey &&
                          s.day === day &&
                          s.period === pNum,
                      );
                      return (
                        <td key={day} className="border border-slate-800 px-2 py-1.5 text-center align-middle">
                          {matched.length > 0 ? (
                            matched.map((s) => (
                              <div key={s.id}>
                                <div className="font-bold">
                                  Kelas {classMap.get(s.classId)?.nama ?? s.classId}
                                </div>
                                <div className="text-[10px]">{s.subjectNama}</div>
                                {info && (
                                  <div className="text-[9px] text-slate-500 tabular-nums">
                                    {info.timeLabel}
                                  </div>
                                )}
                              </div>
                            ))
                          ) : (
                            <span className="text-slate-400 text-[10px]">
                              {info ? info.timeLabel : '—'}
                            </span>
                          )}
                        </td>
                      );
                    }

                    const slot = draft.slots.find(
                      (s) => s.classId === activeClassId && s.day === day && s.period === pNum,
                    );
                    return (
                      <td key={day} className="border border-slate-800 px-2 py-1.5 text-center align-middle">
                        {slot ? (
                          <div>
                            <div className="font-bold">{slot.subjectNama}</div>
                            <div className="text-[10px] text-slate-700">{slot.teacherName}</div>
                            {info && (
                              <div className="text-[9px] text-slate-500 tabular-nums">
                                {info.timeLabel}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[10px]">
                            Kosong {info ? `(${info.timeLabel})` : ''}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="grid grid-cols-2 gap-8 pt-4 text-xs">
          <div>
            <p>Mengetahui,</p>
            <p>Kepala Sekolah</p>
            <div className="h-14" />
            <p className="font-bold underline">{db.config.kepalaSekolah || '-'}</p>
            <p>NIP. {db.config.nipKepalaSekolah || '-'}</p>
          </div>
          <div className="pl-12">
            <p>
              {db.config.kota || 'Kota'}, Tahun Ajaran {db.config.tahunAjaran}
            </p>
            <p>Waka Urusan Kurikulum</p>
            <div className="h-14" />
            <p className="font-bold underline">{db.config.wakaKurikulum || '-'}</p>
            <p>NIP. {db.config.nipWakaKurikulum || '-'}</p>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="space-y-5 no-print">
        {/* Top Action & Header Banner */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {canEdit ? 'Jadwal Pelajaran Anti-Bentrok' : 'Jadwal Pelajaran Resmi'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                {db.config.namaSekolah} · Semester {db.config.semester} {db.config.tahunAjaran}
                {draft.updatedAt
                  ? ` · Tersimpan di Cloud (${new Date(draft.updatedAt).toLocaleDateString('id-ID')})`
                  : canEdit
                    ? ' · Belum disimpan ke Cloud'
                    : ' · Menunggu publikasi dari Urusan Kurikulum'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => handleGenerateSchedule(true)}
                    disabled={generating}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-teal-600 to-sky-600 hover:from-teal-700 hover:to-sky-700 rounded-xl shadow-xs transition-all whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <Wand2 className="w-4 h-4 shrink-0" />
                    <span>{generating ? 'Menyusun...' : 'Susun Otomatis Anti-Bentrok'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveToCloud}
                    disabled={saving}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-all whitespace-nowrap shrink-0 ${
                      isDirty
                        ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Save className="w-4 h-4 shrink-0" />
                    <span>{saving ? 'Menyimpan...' : isDirty ? 'Simpan Jadwal *' : 'Simpan ke Cloud'}</span>
                  </button>
                </>
              )}

              {(canEdit || hasPublishedSchedule) && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPrintPreviewMode(innerTab === 'teacher_view' ? 'teacher' : 'class')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-4 h-4 shrink-0" />
                    <span>Pratinjau & Cetak</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      exportTimetablePdf(
                        draft,
                        db,
                        innerTab === 'teacher_view'
                          ? { mode: 'teacher', teacherKey: selectedTeacherKey }
                          : { mode: 'all_classes' },
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>{innerTab === 'teacher_view' ? 'PDF Guru' : 'PDF Semua Kelas'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => exportTimetableDocx(draft, db, { mode: 'all_classes' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-xl hover:bg-sky-100 whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>Word (.docx)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => exportTimetableExcel(draft, db)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>Excel</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {!canEdit && (
            <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-sky-900 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-sky-700 shrink-0" />
              <span>
                Jadwal pelajaran disusun dan dikelola oleh Admin / Urusan Kurikulum. Halaman ini hanya menampilkan jadwal yang sudah jadi untuk dipantau, dicetak, atau diunduh.
              </span>
            </div>
          )}

          {/* 4-column Summary Metrics Strip (Kurikulum Editor Only) */}
          {canEdit && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                <p className="text-xs text-slate-500">Slot Terjadwal</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                  {analysis.totalScheduledJp} / {analysis.totalTargetJp} JP
                </p>
              </div>

              <div
                className={`rounded-xl border px-3.5 py-3 ${
                  analysis.teacherClashesCount === 0 && analysis.classClashesCount === 0
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-rose-200 bg-rose-50/70'
                }`}
              >
                <p className="text-xs text-slate-600">Validasi Anti-Bentrok</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  {analysis.teacherClashesCount === 0 && analysis.classClashesCount === 0 ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-lg font-bold text-emerald-800 tabular-nums">
                        0 Bentrok
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="text-lg font-bold text-rose-800 tabular-nums">
                        {analysis.teacherClashesCount + analysis.classClashesCount} Bentrok
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                <p className="text-xs text-slate-500">Kapasitas Minggu</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                  {weeklyCapacity} JP · {draft.days.length} Hari
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                <p className="text-xs text-slate-500">Guru & Kelas</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                  {analysis.teacherWorkloads.length} Guru · {orderedClasses.length} Kelas
                </p>
              </div>
            </div>
          )}

          {/* Segmented Inner Tabs */}
          {(canEdit || hasPublishedSchedule) && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl w-fit">
              <button
                type="button"
                onClick={() => setInnerTab('schedule_grid')}
                className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  innerTab === 'schedule_grid'
                    ? 'bg-white text-teal-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Jadwal Kelas & Matriks
              </button>
              <button
                type="button"
                onClick={() => setInnerTab('teacher_view')}
                className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  innerTab === 'teacher_view'
                    ? 'bg-white text-teal-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Jadwal Per Guru
              </button>
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => setInnerTab('time_settings')}
                    className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      innerTab === 'time_settings'
                        ? 'bg-white text-teal-800 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Jam, Hari & Istirahat
                  </button>
                  <button
                    type="button"
                    onClick={() => setInnerTab('loads_teachers')}
                    className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      innerTab === 'loads_teachers'
                        ? 'bg-white text-teal-800 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Mapel, JP & Guru Pengampu
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        {!canEdit && !hasPublishedSchedule && (
          <section className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2.5 shadow-2xs">
            <CalendarClock className="w-10 h-10 text-slate-400 mx-auto" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Jadwal Pelajaran Belum Dipublikasikan
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto leading-relaxed">
              Admin / Urusan Kurikulum belum menyimpan jadwal pelajaran resmi untuk semester ini.
              Setelah jadwal selesai disusun dan disimpan ke cloud, jadwal kelas serta jadwal mengajar Anda akan tampil otomatis di sini.
            </p>
          </section>
        )}

        {/* Conflict & Unplaced Alerts (Kurikulum Editor Only) */}
        {canEdit && (analysis.conflicts.length > 0 || unplacedReport.length > 0) && (
          <section className="bg-white border border-rose-200 rounded-2xl p-4 sm:p-5 space-y-3">
            {analysis.conflicts.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-rose-800">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Terdeteksi {analysis.conflicts.length} Catatan Bentrok / Aturan Waktu</span>
                </div>
                <ul className="space-y-1 text-xs text-rose-700 list-disc pl-5">
                  {analysis.conflicts.slice(0, 8).map((c) => (
                    <li key={c.id}>{c.message}</li>
                  ))}
                </ul>
              </div>
            )}

            {unplacedReport.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-rose-100">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Slot Belum Terpenuhi Setelah Penyusunan Otomatis</span>
                </div>
                <ul className="space-y-1 text-xs text-amber-800 list-disc pl-5">
                  {unplacedReport.map((u) => (
                    <li key={`${u.classId}-${u.subjectId}`}>
                      Kelas <strong>{u.classNama}</strong> — {u.subjectNama} ({u.teacherName}): kurang{' '}
                      <strong>{u.missingJp} JP</strong>. {u.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* TAB 1: SCHEDULE GRID (PER CLASS & MATRIX ALL CLASSES) */}
        {innerTab === 'schedule_grid' && (canEdit || hasPublishedSchedule) && (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setGridViewMode('per_class')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                      gridViewMode === 'per_class'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tampilan Per Kelas
                  </button>
                  <button
                    type="button"
                    onClick={() => setGridViewMode('all_classes')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                      gridViewMode === 'all_classes'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Matriks Semua Kelas
                  </button>
                </div>

                {gridViewMode === 'per_class' ? (
                  <div className="flex items-center gap-2">
                    <label htmlFor="jadwal-class-select" className="text-xs font-medium text-slate-600">
                      Kelas:
                    </label>
                    <select
                      id="jadwal-class-select"
                      value={activeClassId}
                      onChange={(e) => onChangeClass(e.target.value)}
                      className="px-3 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      {orderedClasses.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          Kelas {cls.nama} ({cls.tingkat})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <label htmlFor="jadwal-matrix-day" className="text-xs font-medium text-slate-600">
                      Hari:
                    </label>
                    <select
                      id="jadwal-matrix-day"
                      value={matrixDay}
                      onChange={(e) => setMatrixDay(e.target.value as WeekdayName)}
                      className="px-3 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      {draft.days.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {gridViewMode === 'per_class' && selectedClass && (
                  <button
                    type="button"
                    onClick={() =>
                      exportTimetablePdf(draft, db, { mode: 'class', classId: selectedClass.id })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF Kelas {selectedClass.nama}</span>
                  </button>
                )}

                {canEdit && draft.slots.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setClearConfirmOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-xl hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Kosongkan Jadwal</span>
                  </button>
                )}
              </div>
            </div>

            {draft.slots.length === 0 && canEdit && (
              <div className="rounded-xl border border-dashed border-teal-300 bg-teal-50/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="text-xs sm:text-sm text-slate-700">
                  Belum ada slot pelajaran terjadwal. Sesuaikan jam/istirahat serta beban JP di tab sebelah jika perlu, atau langsung klik{' '}
                  <strong>Susun Otomatis Anti-Bentrok</strong>.
                </div>
                <button
                  type="button"
                  onClick={() => handleGenerateSchedule(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl whitespace-nowrap shrink-0"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Susun Sekarang</span>
                </button>
              </div>
            )}

            {/* PER-CLASS VIEW */}
            {gridViewMode === 'per_class' && (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full min-w-[780px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 w-24 border-r border-slate-200">
                        Jam Ke
                      </th>
                      {draft.days.map((day) => (
                        <th
                          key={day}
                          className="px-3 py-2.5 text-center font-semibold text-slate-800 border-r last:border-r-0 border-slate-200"
                        >
                          <div>{day}</div>
                          <div className="text-[11px] font-normal text-slate-500 tabular-nums">
                            {draft.dayPeriodCounts?.[day] ?? 0} JP
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {unifiedRows.map((row) => {
                      if (row.kind === 'break') {
                        return (
                          <tr key={row.key} className="bg-amber-50/75 border-b border-amber-200/80">
                            <td className="px-3 py-2 font-semibold text-amber-900 border-r border-amber-200/80">
                              {row.label}
                            </td>
                            {draft.days.map((day) => {
                              const info = row.timeByDay.get(day);
                              return (
                                <td
                                  key={day}
                                  className="px-2.5 py-2 text-center text-amber-900 border-r last:border-r-0 border-amber-200/80"
                                >
                                  {info ? (
                                    <span className="font-medium tabular-nums">
                                      {row.label} · {info.timeLabel}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      }

                      const pNum = row.periodNumber!;
                      return (
                        <tr
                          key={row.key}
                          className="border-b last:border-b-0 border-slate-200 hover:bg-slate-50/40"
                        >
                          <td className="px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/60 border-r border-slate-200 tabular-nums align-middle">
                            Jam {pNum}
                          </td>
                          {draft.days.map((day) => {
                            const maxP = Number(draft.dayPeriodCounts?.[day] ?? 0);
                            if (pNum > maxP) {
                              return (
                                <td
                                  key={day}
                                  className="px-2 py-2 text-center bg-slate-100/60 text-slate-400 border-r last:border-r-0 border-slate-200"
                                >
                                  —
                                </td>
                              );
                            }

                            const info = row.timeByDay.get(day);
                            if (info && !info.isTeachingSlot) {
                              return (
                                <td
                                  key={day}
                                  className="px-2 py-2 text-center bg-amber-50/90 text-amber-900 border-r last:border-r-0 border-slate-200"
                                >
                                  <div className="font-semibold">{info.breakLabel || 'Kegiatan'}</div>
                                  <div className="text-[10px] text-amber-700 tabular-nums mt-0.5">
                                    {info.timeLabel}
                                  </div>
                                </td>
                              );
                            }

                            const slot = draft.slots.find(
                              (s) =>
                                s.classId === activeClassId &&
                                s.day === day &&
                                s.period === pNum,
                            );
                            const hasConflict = slot ? conflictSlotIds.has(slot.id) : false;
                            const palette = slot
                              ? subjectPaletteMap.get(slot.subjectId) || SUBJECT_COLOR_PALETTES[0]
                              : '';

                            return (
                              <td
                                key={day}
                                className="p-1.5 border-r last:border-r-0 border-slate-200 align-top"
                              >
                                <div
                                  role={canEdit ? 'button' : undefined}
                                  tabIndex={canEdit ? 0 : undefined}
                                  onClick={() => canEdit && openCellEditor(activeClassId, day, pNum)}
                                  onKeyDown={(e) => {
                                    if (canEdit && (e.key === 'Enter' || e.key === ' ')) {
                                      e.preventDefault();
                                      openCellEditor(activeClassId, day, pNum);
                                    }
                                  }}
                                  className={`min-h-[68px] rounded-lg p-2 border transition-all flex flex-col justify-between ${
                                    canEdit ? 'cursor-pointer hover:shadow-xs' : ''
                                  } ${
                                    slot
                                      ? canEdit && hasConflict
                                        ? 'bg-rose-50 border-rose-400 text-rose-900'
                                        : palette
                                      : `bg-white border-dashed border-slate-200 text-slate-400 ${
                                          canEdit ? 'hover:border-teal-300' : ''
                                        }`
                                  }`}
                                >
                                  {slot ? (
                                    <>
                                      <div className="flex items-start justify-between gap-1">
                                        <span className="font-bold leading-tight text-xs line-clamp-2">
                                          {slot.subjectNama}
                                        </span>
                                        {canEdit && (
                                          <button
                                            type="button"
                                            onClick={(e) => toggleSlotLock(slot, e)}
                                            title={
                                              slot.locked
                                                ? 'Slot dikunci (klik untuk lepas kunci)'
                                                : 'Kunci slot agar tidak berubah saat susun otomatis'
                                            }
                                            className={`p-0.5 rounded shrink-0 ${
                                              slot.locked
                                                ? 'text-teal-700 bg-white/80'
                                                : 'text-slate-400 hover:text-slate-700'
                                            }`}
                                          >
                                            {slot.locked ? (
                                              <Lock className="w-3 h-3" />
                                            ) : (
                                              <Unlock className="w-3 h-3" />
                                            )}
                                          </button>
                                        )}
                                      </div>
                                      <div className="mt-1 space-y-0.5">
                                        <p className="text-[11px] font-medium truncate">
                                          {slot.teacherName}
                                        </p>
                                        {info && (
                                          <p className="text-[10px] opacity-75 tabular-nums">
                                            {info.timeLabel}
                                          </p>
                                        )}
                                      </div>
                                    </>
                                  ) : (
                                    <div className="h-full flex flex-col items-center justify-center text-center py-1">
                                      <span className="text-[11px]">
                                        {canEdit ? '+ Pilih Mapel' : 'Kosong'}
                                      </span>
                                      {info && (
                                        <span className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                                          {info.timeLabel}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* MATRIX ALL CLASSES VIEW FOR SELECTED DAY */}
            {gridViewMode === 'all_classes' && (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full min-w-[780px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-3 py-2.5 text-left font-semibold text-slate-700 w-36 border-r border-slate-200">
                        Jam & Waktu ({matrixDay})
                      </th>
                      {orderedClasses.map((cls) => (
                        <th
                          key={cls.id}
                          className="px-2.5 py-2.5 text-center font-semibold text-slate-800 border-r last:border-r-0 border-slate-200 min-w-[130px]"
                        >
                          Kelas {cls.nama}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {buildDayTimeline(matrixDay, draft).map((item) => {
                      if (item.kind === 'break') {
                        return (
                          <tr
                            key={item.id}
                            className="bg-amber-50/80 border-b border-amber-200/80"
                          >
                            <td className="px-3 py-2 font-semibold text-amber-900 border-r border-amber-200/80 tabular-nums">
                              <div>{item.periodNumber ? `Jam ${item.periodNumber}` : 'Jeda'}</div>
                              <div className="text-[10px] font-normal">{item.timeLabel}</div>
                            </td>
                            <td
                              colSpan={Math.max(1, orderedClasses.length)}
                              className="px-3 py-2 text-center font-semibold text-amber-900"
                            >
                              {item.breakRule?.label || 'Istirahat / Kegiatan Non-Mapel'}
                            </td>
                          </tr>
                        );
                      }

                      const pNum = item.periodNumber!;
                      return (
                        <tr
                          key={item.id}
                          className="border-b last:border-b-0 border-slate-200"
                        >
                          <td className="px-3 py-2 font-semibold text-slate-700 bg-slate-50/60 border-r border-slate-200 tabular-nums">
                            <div>Jam {pNum}</div>
                            <div className="text-[10px] font-normal text-slate-500">
                              {item.timeLabel}
                            </div>
                          </td>
                          {orderedClasses.map((cls) => {
                            const slot = draft.slots.find(
                              (s) =>
                                s.classId === cls.id &&
                                s.day === matrixDay &&
                                s.period === pNum,
                            );
                            const hasConflict = slot ? conflictSlotIds.has(slot.id) : false;
                            const palette = slot
                              ? subjectPaletteMap.get(slot.subjectId) || SUBJECT_COLOR_PALETTES[0]
                              : '';
                              return (
                                <td
                                  key={cls.id}
                                  className="p-1.5 border-r last:border-r-0 border-slate-200 align-top"
                                >
                                  {canEdit ? (
                                    <button
                                      type="button"
                                      onClick={() => openCellEditor(cls.id, matrixDay, pNum)}
                                      className={`w-full min-h-[54px] text-left rounded-lg p-1.5 border transition-colors ${
                                        slot
                                          ? hasConflict
                                            ? 'bg-rose-50 border-rose-400 text-rose-900'
                                            : palette
                                          : 'bg-white border-dashed border-slate-200 text-slate-400 hover:border-teal-300'
                                      }`}
                                    >
                                      {slot ? (
                                        <>
                                          <div className="font-bold text-[11px] truncate">
                                            {slot.subjectKode} · {slot.subjectNama}
                                          </div>
                                          <div className="text-[10px] truncate mt-0.5 opacity-90">
                                            {slot.teacherName}
                                          </div>
                                        </>
                                      ) : (
                                        <span className="text-[10px] block text-center py-2">
                                          + Isi
                                        </span>
                                      )}
                                    </button>
                                  ) : (
                                    <div
                                      className={`w-full min-h-[54px] text-left rounded-lg p-1.5 border ${
                                        slot
                                          ? palette
                                          : 'bg-white border-dashed border-slate-200 text-slate-400'
                                      }`}
                                    >
                                      {slot ? (
                                        <>
                                          <div className="font-bold text-[11px] truncate">
                                            {slot.subjectKode} · {slot.subjectNama}
                                          </div>
                                          <div className="text-[10px] truncate mt-0.5 opacity-90">
                                            {slot.teacherName}
                                          </div>
                                        </>
                                      ) : (
                                        <span className="text-[10px] block text-center py-2">
                                          —
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

            {/* Class load progress summary below grid (Kurikulum Editor Only) */}
            {canEdit && selectedClass && gridViewMode === 'per_class' && (
              <div className="pt-2 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Ringkasan Pemenuhan JP Kelas {selectedClass.nama}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
                  {analysis.loadFulfillments
                    .filter((l) => l.classId === selectedClass.id)
                    .map((item) => (
                      <div
                        key={`${item.classId}-${item.subjectId}`}
                        className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 ${
                          item.diff === 0
                            ? 'border-emerald-200 bg-emerald-50/40 text-slate-800'
                            : 'border-amber-200 bg-amber-50/50 text-amber-900'
                        }`}
                      >
                        <span className="truncate font-medium" title={item.subjectNama}>
                          {item.subjectKode} · {item.subjectNama}
                        </span>
                        <span className="font-mono font-bold tabular-nums shrink-0">
                          {item.scheduledJp}/{item.targetJp}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: TEACHER SCHEDULE & WORKLOAD RECAP */}
        {innerTab === 'teacher_view' && (canEdit || hasPublishedSchedule) && (
          <div className="space-y-5">
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label htmlFor="teacher-schedule-select" className="text-xs font-medium text-slate-600">
                    Pilih Guru:
                  </label>
                  <select
                    id="teacher-schedule-select"
                    value={selectedTeacher?.teacherKey ?? ''}
                    onChange={(e) => setSelectedTeacherKey(e.target.value)}
                    className="px-3 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    {visibleTeachers.map((t) => (
                      <option key={t.teacherKey} value={t.teacherKey}>
                        {t.teacherName} ({t.scheduledJp} JP)
                      </option>
                    ))}
                  </select>

                  {selectedTeacher && (
                    <span className="text-xs text-slate-500">
                      {selectedTeacher.subjectNames.join(', ')} · {selectedTeacher.classNames.length} kelas · {selectedTeacher.scheduledJp} JP/minggu
                    </span>
                  )}
                </div>

                {selectedTeacher && (
                  <button
                    type="button"
                    onClick={() =>
                      exportTimetablePdf(draft, db, {
                        mode: 'teacher',
                        teacherKey: selectedTeacher.teacherKey,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 whitespace-nowrap self-start sm:self-auto"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF Jadwal Guru</span>
                  </button>
                )}
              </div>

              {selectedTeacher ? (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full min-w-[740px] border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="px-3 py-2.5 text-left font-semibold text-slate-700 w-24 border-r border-slate-200">
                          Jam Ke
                        </th>
                        {draft.days.map((day) => (
                          <th
                            key={day}
                            className="px-3 py-2.5 text-center font-semibold text-slate-800 border-r last:border-r-0 border-slate-200"
                          >
                            {day}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {unifiedRows.map((row) => {
                        if (row.kind === 'break') {
                          return (
                            <tr key={row.key} className="bg-amber-50/75 border-b border-amber-200/80">
                              <td className="px-3 py-2 font-semibold text-amber-900 border-r border-amber-200/80">
                                {row.label}
                              </td>
                              {draft.days.map((day) => {
                                const info = row.timeByDay.get(day);
                                return (
                                  <td
                                    key={day}
                                    className="px-2 py-2 text-center text-amber-900 border-r last:border-r-0 border-amber-200/80 tabular-nums"
                                  >
                                    {info ? `${row.label} · ${info.timeLabel}` : '—'}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        }
                        const pNum = row.periodNumber!;
                        return (
                          <tr key={row.key} className="border-b last:border-b-0 border-slate-200">
                            <td className="px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/60 border-r border-slate-200 tabular-nums">
                              Jam {pNum}
                            </td>
                            {draft.days.map((day) => {
                              const maxP = Number(draft.dayPeriodCounts?.[day] ?? 0);
                              if (pNum > maxP) {
                                return (
                                  <td
                                    key={day}
                                    className="px-2 py-2 text-center bg-slate-100/60 text-slate-400 border-r last:border-r-0 border-slate-200"
                                  >
                                    —
                                  </td>
                                );
                              }
                              const info = row.timeByDay.get(day);
                              if (info && !info.isTeachingSlot) {
                                return (
                                  <td
                                    key={day}
                                    className="px-2 py-2 text-center bg-amber-50 text-amber-900 border-r last:border-r-0 border-slate-200"
                                  >
                                    {info.breakLabel || 'Kegiatan'}
                                  </td>
                                );
                              }
                              const matched = draft.slots.filter(
                                (s) =>
                                  normalizeTeacherName(s.teacherName) === selectedTeacher.teacherKey &&
                                  s.day === day &&
                                  s.period === pNum,
                              );
                              const unav = isTeacherUnavailableAt(
                                draft.unavailable,
                                selectedTeacher.teacherName,
                                day,
                                pNum,
                              );
                              return (
                                <td
                                  key={day}
                                  className="p-1.5 border-r last:border-r-0 border-slate-200 align-top"
                                >
                                  {matched.length > 0 ? (
                                    <div
                                      className={`rounded-lg p-2 border ${
                                        matched.length > 1
                                          ? 'bg-rose-50 border-rose-400 text-rose-900'
                                          : 'bg-teal-50 border-teal-200 text-teal-900'
                                      }`}
                                    >
                                      {matched.map((s) => {
                                        const clsName =
                                          orderedClasses.find((c) => c.id === s.classId)?.nama ??
                                          s.classId;
                                        return (
                                          <div key={s.id}>
                                            <div className="font-bold">Kelas {clsName}</div>
                                            <div className="text-[11px]">{s.subjectNama}</div>
                                          </div>
                                        );
                                      })}
                                      {info && (
                                        <div className="text-[10px] opacity-75 tabular-nums mt-1">
                                          {info.timeLabel}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div
                                      className={`min-h-[50px] rounded-lg p-2 flex flex-col items-center justify-center text-[10px] ${
                                        unav
                                          ? 'bg-slate-100 text-slate-500 border border-slate-200'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      <span>{unav ? 'Berhalangan' : 'Kosong'}</span>
                                      {info && <span className="tabular-nums">{info.timeLabel}</span>}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate-500">Belum ada data beban guru yang diatur.</p>
              )}
            </section>

            {/* Rekap Beban Mengajar Semua Guru (Kurikulum Editor Only) */}
            {canEdit && (
              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Rekap Beban Mengajar Seluruh Guru
                </h2>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="px-3 py-2 text-left w-10">No</th>
                      <th className="px-3 py-2 text-left">Nama Guru</th>
                      <th className="px-3 py-2 text-left">Mapel</th>
                      <th className="px-3 py-2 text-left">Kelas Diampu</th>
                      <th className="px-3 py-2 text-right">Target JP</th>
                      <th className="px-3 py-2 text-right">Terjadwal</th>
                      <th className="px-3 py-2 text-left">Hari Aktif</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.teacherWorkloads.map((t, idx) => (
                      <tr
                        key={t.teacherKey}
                        onClick={() => setSelectedTeacherKey(t.teacherKey)}
                        className={`border-b last:border-b-0 border-slate-200 cursor-pointer transition-colors ${
                          t.teacherKey === selectedTeacher?.teacherKey
                            ? 'bg-teal-50/70'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-2 tabular-nums text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          <div>{t.teacherName}</div>
                          {t.teacherNip && (
                            <div className="text-[11px] font-normal text-slate-500 tabular-nums">
                              NIP. {t.teacherNip}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{t.subjectNames.join(', ')}</td>
                        <td className="px-3 py-2 text-slate-700">{t.classNames.join(', ')}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{t.targetJp}</td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                            t.scheduledJp === t.targetJp ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {t.scheduledJp}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {t.activeDays.length > 0 ? t.activeDays.join(', ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 3: TIME, DAYS, PERIOD COUNTS & BREAKS (KURIKULUM ONLY) */}
        {innerTab === 'time_settings' && canEdit && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7 space-y-5">
              {/* Days & Period Counts */}
              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-teal-700" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Hari Aktif, Durasi & Jumlah Jam per Hari
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="tt-start-time"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Jam Mulai Pelajaran (Pagi)
                    </label>
                    <input
                      id="tt-start-time"
                      type="time"
                      value={draft.startTime}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          startTime: e.target.value || '07:00',
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tt-duration"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Durasi 1 Jam Pelajaran (Menit)
                    </label>
                    <input
                      id="tt-duration"
                      type="number"
                      min={15}
                      max={120}
                      value={draft.periodDurationMinutes}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          periodDurationMinutes: Math.max(
                            15,
                            Math.min(120, Number(e.target.value) || 40),
                          ),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <p className="text-xs font-medium text-slate-700">
                    Pilih Hari Masuk & Jumlah JP Maksimal per Hari:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ALL_WEEKDAYS.map((day) => {
                      const active = draft.days.includes(day);
                      const count = Number(draft.dayPeriodCounts?.[day] ?? 0);
                      const teachingCount = active
                        ? getTeachingPeriodsForDay(day, draft).length
                        : 0;
                      return (
                        <div
                          key={day}
                          className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-3 ${
                            active
                              ? 'border-teal-200 bg-teal-50/40'
                              : 'border-slate-200 bg-slate-50/70 opacity-75'
                          }`}
                        >
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() => handleToggleDay(day)}
                              className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span className="text-sm font-semibold text-slate-900">{day}</span>
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              max={14}
                              disabled={!active}
                              value={count}
                              onChange={(e) => {
                                const next = Math.max(
                                  0,
                                  Math.min(14, Math.round(Number(e.target.value) || 0)),
                                );
                                updateDraft((prev) => ({
                                  ...prev,
                                  dayPeriodCounts: {
                                    ...prev.dayPeriodCounts,
                                    [day]: next,
                                  },
                                }));
                              }}
                              className="w-16 px-2 py-1 text-xs font-bold text-center border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 tabular-nums"
                            />
                            <span className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                              JP ({teachingCount} efektif)
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Break & Special Activity Rules */}
              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Jam Istirahat, Upacara & Kegiatan Khusus
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Slot istirahat & kegiatan tidak akan diisi mata pelajaran oleh penyusun jadwal.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleAddBreak({
                          label: 'Istirahat',
                          placement: 'after_period',
                          periodNumber: 4,
                          durationMinutes: 20,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Istirahat / Kegiatan</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {draft.breaks.length === 0 && (
                    <p className="text-xs text-slate-500 py-3 text-center border border-dashed border-slate-200 rounded-xl">
                      Belum ada jam istirahat atau kegiatan khusus. Klik Tambah Istirahat di atas.
                    </p>
                  )}

                  {draft.breaks.map((br) => (
                    <div
                      key={br.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Nama Jeda / Kegiatan
                          </label>
                          <input
                            type="text"
                            value={br.label}
                            onChange={(e) =>
                              handleUpdateBreak(br.id, { label: e.target.value })
                            }
                            placeholder="Contoh: Istirahat 1"
                            className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Posisi Penempatan
                          </label>
                          <select
                            value={
                              br.replacesTeachingPeriod ? 'replace_period' : br.placement
                            }
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === 'replace_period') {
                                handleUpdateBreak(br.id, {
                                  replacesTeachingPeriod: true,
                                  placement: 'before_period',
                                });
                              } else {
                                handleUpdateBreak(br.id, {
                                  replacesTeachingPeriod: false,
                                  placement: v as TimetableBreakPlacement,
                                });
                              }
                            }}
                            className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="after_period">Setelah Jam ke-</option>
                            <option value="before_period">Sebelum Jam ke-</option>
                            <option value="replace_period">Menggantikan Jam ke-</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Jam ke-
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={14}
                            value={br.periodNumber}
                            onChange={(e) =>
                              handleUpdateBreak(br.id, {
                                periodNumber: Math.max(
                                  1,
                                  Math.min(14, Number(e.target.value) || 1),
                                ),
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Durasi (mnt)
                          </label>
                          <input
                            type="number"
                            min={5}
                            max={180}
                            value={br.durationMinutes}
                            onChange={(e) =>
                              handleUpdateBreak(br.id, {
                                durationMinutes: Math.max(
                                  5,
                                  Math.min(180, Number(e.target.value) || 15),
                                ),
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                          />
                        </div>

                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleDeleteBreak(br.id)}
                            className="p-2 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                            title="Hapus aturan jeda"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 mr-1">Berlaku pada hari:</span>
                        {draft.days.map((d) => {
                          const checked = br.days.length === 0 || br.days.includes(d);
                          return (
                            <button
                              key={d}
                              type="button"
                              onClick={() => {
                                const current =
                                  br.days.length === 0 ? [...draft.days] : [...br.days];
                                const next = current.includes(d)
                                  ? current.filter((x) => x !== d)
                                  : [...current, d];
                                if (next.length > 0) {
                                  handleUpdateBreak(br.id, { days: next });
                                }
                              }}
                              className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors ${
                                checked
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'bg-white text-slate-600 border-slate-300'
                              }`}
                            >
                              {d}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Live Daily Bell Preview */}
            <div className="xl:col-span-5">
              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-3 sticky top-20">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Pratinjau Struktur Waktu Harian
                  </h2>
                  <select
                    value={previewBellDay}
                    onChange={(e) => setPreviewBellDay(e.target.value as WeekdayName)}
                    className="px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                  >
                    {draft.days.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="px-3 py-2 text-left">Slot</th>
                        <th className="px-3 py-2 text-left">Waktu</th>
                        <th className="px-3 py-2 text-left">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {buildDayTimeline(previewBellDay, draft).map((item) => (
                        <tr
                          key={item.id}
                          className={`border-b last:border-b-0 border-slate-200 ${
                            item.isTeachingSlot ? 'bg-white' : 'bg-amber-50/75 text-amber-900'
                          }`}
                        >
                          <td className="px-3 py-2 font-semibold tabular-nums">
                            {item.periodNumber ? `Jam ${item.periodNumber}` : 'Jeda'}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums">{item.timeLabel}</td>
                          <td className="px-3 py-2">
                            {item.isTeachingSlot
                              ? `Jam Pelajaran (${draft.periodDurationMinutes} mnt)`
                              : `${item.breakRule?.label || 'Istirahat'} (${item.breakRule?.durationMinutes ?? 15} mnt)`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 4: SUBJECT LOADS (JP/WEEK) & ASSIGNED TEACHERS (KURIKULUM ONLY) */}
        {innerTab === 'loads_teachers' && canEdit && (
          <div className="space-y-5">
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label
                      htmlFor="loads-class-select"
                      className="block text-[11px] font-medium text-slate-500 mb-1"
                    >
                      Pilih Kelas yang Diatur:
                    </label>
                    <select
                      id="loads-class-select"
                      value={loadsClassId}
                      onChange={(e) => setLoadsClassId(e.target.value)}
                      className="px-3 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl"
                    >
                      {orderedClasses.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          Kelas {cls.nama} ({cls.tingkat})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pt-4 text-xs">
                    <span className="text-slate-500">Total Beban Kelas ini: </span>
                    <strong
                      className={`tabular-nums ${
                        loadsClassTotalJp > weeklyCapacity
                          ? 'text-rose-700'
                          : loadsClassTotalJp === weeklyCapacity
                            ? 'text-emerald-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {loadsClassTotalJp} / {weeklyCapacity} JP tersedia
                    </strong>
                    {loadsClassTotalJp > weeklyCapacity && (
                      <span className="text-rose-600 ml-1">
                        (Melebihi kapasitas minggu! Tambah JP harian atau kurangi beban mapel)
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyJpPresetToClass(orderedClasses.map((c) => c.id))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl hover:bg-indigo-100 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Isi Standar JP Kurikulum Merdeka (Semua Kelas)</span>
                  </button>

                  {loadsClass && (
                    <button
                      type="button"
                      onClick={handleCopyLoadsToTingkat}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100 whitespace-nowrap"
                    >
                      <span>Salin JP & Guru ke Semua Kelas Tingkat {loadsClass.tingkat}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full min-w-[740px] text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="px-3 py-2.5 text-left w-10">No</th>
                      <th className="px-3 py-2.5 text-left">Mata Pelajaran</th>
                      <th className="px-3 py-2.5 text-center w-28">JP / Minggu</th>
                      <th className="px-3 py-2.5 text-center w-36">Blok Maks / Hari</th>
                      <th className="px-3 py-2.5 text-left">Guru Pengampu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadsForActiveClass.map(({ subject, load }, idx) => {
                      const matchedTeacherOption = masterTeachers.find(
                        (t) => t.key === normalizeTeacherName(load.teacherName),
                      );
                      return (
                        <tr
                          key={subject.id}
                          className="border-b last:border-b-0 border-slate-200 hover:bg-slate-50/50"
                        >
                          <td className="px-3 py-2 tabular-nums text-slate-500">{idx + 1}</td>
                          <td className="px-3 py-2">
                            <span className="font-semibold text-slate-900">{subject.nama}</span>
                            <span className="text-slate-400 ml-1.5 font-mono">
                              ({subject.kode})
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={16}
                              value={load.jpPerMinggu}
                              onChange={(e) =>
                                handleUpdateLoad(loadsClassId, subject.id, {
                                  jpPerMinggu: Math.max(
                                    0,
                                    Math.min(16, Math.round(Number(e.target.value) || 0)),
                                  ),
                                })
                              }
                              className="w-16 px-2 py-1 text-xs font-bold text-center border border-slate-300 rounded-lg bg-white tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <select
                              value={load.maxConsecutiveJp}
                              onChange={(e) =>
                                handleUpdateLoad(loadsClassId, subject.id, {
                                  maxConsecutiveJp: Number(e.target.value) || 2,
                                })
                              }
                              className="px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                            >
                              <option value={1}>1 JP per pertemuan</option>
                              <option value={2}>Maks 2 JP berurutan</option>
                              <option value={3}>Maks 3 JP berurutan</option>
                              <option value={4}>Maks 4 JP berurutan</option>
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-col sm:flex-row gap-1.5">
                              <select
                                value={matchedTeacherOption ? matchedTeacherOption.nama : '__custom__'}
                                onChange={(e) => {
                                  if (e.target.value === '__custom__') return;
                                  const opt = masterTeachers.find((t) => t.nama === e.target.value);
                                  handleUpdateLoad(loadsClassId, subject.id, {
                                    teacherName: opt?.nama ?? e.target.value,
                                    teacherNip: opt?.nip ?? '',
                                  });
                                }}
                                className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="__custom__">-- Ketik / Pilih Guru --</option>
                                {masterTeachers.map((t) => (
                                  <option key={t.key} value={t.nama}>
                                    {t.nama}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={load.teacherName}
                                onChange={(e) =>
                                  handleUpdateLoad(loadsClassId, subject.id, {
                                    teacherName: e.target.value,
                                  })
                                }
                                placeholder="Nama guru pengampu"
                                className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Teacher Unavailable / Blocked Days Panel */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Hari / Jam Berhalangan Guru (Opsional)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tentukan hari MGMP, tugas luar, atau jam berhalangan guru agar penyusun jadwal otomatis menghindari slot tersebut.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Guru
                  </label>
                  <select
                    value={unavTeacherName}
                    onChange={(e) => setUnavTeacherName(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="">-- Pilih Guru --</option>
                    {masterTeachers.map((t) => (
                      <option key={t.key} value={t.nama}>
                        {t.nama}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Hari
                  </label>
                  <select
                    value={unavDay}
                    onChange={(e) => setUnavDay(e.target.value as WeekdayName)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                  >
                    {draft.days.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Jam Ke
                  </label>
                  <select
                    value={unavPeriod}
                    onChange={(e) => setUnavPeriod(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                  >
                    <option value={0}>Seharian Penuh</option>
                    {Array.from(
                      { length: Number(draft.dayPeriodCounts?.[unavDay] ?? 8) },
                      (_, i) => i + 1,
                    ).map((p) => (
                      <option key={p} value={p}>
                        Jam ke-{p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddUnavailable}
                    className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </button>
                </div>
              </div>

              {draft.unavailable.length > 0 && (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 text-xs">
                  {draft.unavailable.map((u) => (
                    <div
                      key={u.id}
                      className="px-3.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">{u.teacherName}</span>
                        <span className="text-slate-500 ml-2">
                          · {u.day} · {u.period === 0 ? 'Seharian Penuh' : `Jam ke-${u.period}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            unavailable: prev.unavailable.filter((x) => x.id !== u.id),
                          }))
                        }
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                        title="Hapus aturan berhalangan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Hidden Print Layer */}
      <div className="hidden print:block p-4">
        {renderPrintableSchedule(
          printPreviewMode ?? (innerTab === 'teacher_view' ? 'teacher' : 'class'),
        )}
      </div>

      {/* Print Preview Modal */}
      <PrintPreviewModal
        open={printPreviewMode !== null}
        onClose={() => setPrintPreviewMode(null)}
        title={
          printPreviewMode === 'teacher'
            ? `Pratinjau Cetak Jadwal Mengajar (${selectedTeacher?.teacherName || 'Guru'})`
            : `Pratinjau Cetak Jadwal Kelas ${selectedClass?.nama || ''}`
        }
        subtitle={`${db.config.namaSekolah} · Semester ${db.config.semester} TA ${db.config.tahunAjaran}`}
        paperOrientation="landscape"
        onPrintNow={handlePrintNow}
        onDownloadPdf={() =>
          exportTimetablePdf(
            draft,
            db,
            printPreviewMode === 'teacher'
              ? { mode: 'teacher', teacherKey: selectedTeacherKey }
              : { mode: 'class', classId: activeClassId },
          )
        }
      >
        {printPreviewMode && renderPrintableSchedule(printPreviewMode)}
      </PrintPreviewModal>

      {/* Manual Cell Editor Modal (Kurikulum Editor Only) */}
      {canEdit && (
        <>
          <Modal
            open={cellModal !== null}
            onClose={() => setCellModal(null)}
            title={
              cellModal
                ? `Atur Slot Kelas ${orderedClasses.find((c) => c.id === cellModal.classId)?.nama ?? ''} · ${cellModal.day} Jam ke-${cellModal.period}`
                : 'Atur Slot'
            }
          >
            {cellModal && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mata Pelajaran
                  </label>
                  <select
                    value={cellSubjectId}
                    onChange={(e) => handleChangeModalSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    {db.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.kode} — {s.nama}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Guru Pengampu (Pengecekan Bentrok Otomatis)
                  </label>
                  <select
                    value={
                      masterTeachers.some((t) => t.nama === cellTeacherName)
                        ? cellTeacherName
                        : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value === '__custom__') return;
                      const opt = masterTeachers.find((t) => t.nama === e.target.value);
                      setCellTeacherName(opt?.nama ?? e.target.value);
                      setCellTeacherNip(opt?.nip ?? '');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white mb-2"
                  >
                    <option value="__custom__">-- Pilih dari Daftar Guru --</option>
                    {masterTeachers.map((t) => {
                      const busy = busyTeachersAtModalSlot.get(t.key);
                      return (
                        <option key={t.key} value={t.nama}>
                          {t.nama} {busy ? `(Bentrok: di Kelas ${busy.className})` : '(Tersedia)'}
                        </option>
                      );
                    })}
                  </select>

                  <input
                    type="text"
                    value={cellTeacherName}
                    onChange={(e) => setCellTeacherName(e.target.value)}
                    placeholder="Nama guru pengampu"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  />

                  {(() => {
                    const clash = busyTeachersAtModalSlot.get(normalizeTeacherName(cellTeacherName));
                    const unav = isTeacherUnavailableAt(
                      draft.unavailable,
                      cellTeacherName,
                      cellModal.day,
                      cellModal.period,
                    );
                    if (clash) {
                      return (
                        <p className="text-xs text-rose-700 mt-1.5 font-medium">
                          Peringatan Bentrok: {cellTeacherName} sedang mengajar {clash.subjectKode} di Kelas{' '}
                          {clash.className} pada {cellModal.day} Jam ke-{cellModal.period}.
                        </p>
                      );
                    }
                    if (unav) {
                      return (
                        <p className="text-xs text-amber-700 mt-1.5 font-medium">
                          Catatan: {cellTeacherName} tercatat berhalangan pada waktu ini.
                        </p>
                      );
                    }
                    return null;
                  })()}
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cellLocked}
                    onChange={(e) => setCellLocked(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-teal-600"
                  />
                  <span>Kunci slot ini (tidak diubah saat Susun Otomatis ulang)</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={handleClearCellModal}
                    className="px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100"
                  >
                    Kosongkan Slot
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCellModal(null)}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCellModal}
                      className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl"
                    >
                      Terapkan ke Slot
                    </button>
                  </div>
                </div>
              </div>
            )}
          </Modal>

          {/* Clear Schedule Confirm Dialog */}
          <ConfirmDialog
            open={clearConfirmOpen}
            title="Kosongkan Semua Slot Jadwal?"
            message="Seluruh susunan slot jadwal pelajaran di draf saat ini akan dikosongkan. Pengaturan jam istirahat dan beban JP tetap tersimpan."
            confirmLabel="Ya, Kosongkan"
            danger
            onCancel={() => setClearConfirmOpen(false)}
            onConfirm={() => {
              updateDraft((prev) => ({ ...prev, slots: [] }));
              setUnplacedReport([]);
              setClearConfirmOpen(false);
            }}
          />
        </>
      )}
    </>
  );
}
