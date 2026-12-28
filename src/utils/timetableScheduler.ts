import type {
  Classroom,
  DatabaseState,
  SchoolTimetable,
  Subject,
  TimetableBreakRule,
  TimetableSlotEntry,
  TimetableSubjectLoad,
  TimetableTeacherUnavailable,
  WeekdayName,
} from '../types/curriculum.ts';
import { compareClasses, compareClassNames, sortClasses } from './classOrder.ts';
import { resolveTeacherForClassSubject } from './teachingAssignments.ts';
import { normalizeNipValue, normalizeTeacherName } from './teacherDirectory.ts';

export const ALL_WEEKDAYS: WeekdayName[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const SENIN_KAMIS_DAYS: WeekdayName[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
];

export const PJOK_PREFERRED_MAX_PERIOD = 4;
export const MAX_TEACHER_CONSECUTIVE_IN_CLASS = 3;

export const DEFAULT_TIMETABLE_DAYS: WeekdayName[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const DEFAULT_DAY_PERIOD_COUNTS: Record<WeekdayName, number> = {
  Senin: 8,
  Selasa: 8,
  Rabu: 8,
  Kamis: 8,
  Jumat: 5,
  Sabtu: 5,
};

export const DEFAULT_DAY_PERIOD_DURATIONS: Record<WeekdayName, number> = {
  Senin: 40,
  Selasa: 40,
  Rabu: 40,
  Kamis: 40,
  Jumat: 35,
  Sabtu: 35,
};

export const DEFAULT_DAY_START_TIMES: Record<WeekdayName, string> = {
  Senin: '07:00',
  Selasa: '07:00',
  Rabu: '07:00',
  Kamis: '07:00',
  Jumat: '07:00',
  Sabtu: '07:00',
};

export function isPjokSubject(
  subjectOrName: Pick<Subject, 'kode' | 'nama'> | string,
): boolean {
  const raw =
    typeof subjectOrName === 'string'
      ? subjectOrName
      : `${subjectOrName.kode ?? ''} ${subjectOrName.nama ?? ''}`;
  const text = raw.trim().toLowerCase();
  if (!text) return false;
  if (
    text.includes('pjok') ||
    text.includes('penjaskes') ||
    text.includes('penjas') ||
    text.includes('olahraga') ||
    text.includes('jasmani')
  ) {
    return true;
  }
  const code =
    typeof subjectOrName === 'string'
      ? ''
      : (subjectOrName.kode ?? '').trim().toLowerCase();
  return code === 'pj' || code === 'pjk' || code === 'or';
}

export function getDayGroupLabel(day: WeekdayName): string {
  if (day === 'Jumat') return 'Kokurikuler';
  if (day === 'Sabtu') return 'Ekstrakurikuler';
  return 'Reguler (Senin–Kamis)';
}

const ID_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatIndonesianDate(isoDate?: string): string {
  const raw = String(isoDate ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return raw;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (!year || monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return raw;
  return `${day} ${ID_MONTH_NAMES[monthIdx]} ${year}`;
}

export function formatTimetableTitikMangsa(
  timetable: Pick<SchoolTimetable, 'signCity' | 'signDate'>,
  config: Pick<DatabaseState['config'], 'kota' | 'tahunAjaran'>,
): string {
  const city = (timetable.signCity || config.kota || 'Kota').trim();
  const dateStr = formatIndonesianDate(timetable.signDate);
  if (dateStr) return `${city}, ${dateStr}`;
  return `${city}, Tahun Ajaran ${config.tahunAjaran}`;
}

export function getDayStartTime(
  day: WeekdayName,
  timetable: Pick<SchoolTimetable, 'startTime' | 'dayStartTimes'>,
): string {
  const custom = String(timetable.dayStartTimes?.[day] ?? '').trim();
  if (/^[0-2]\d:[0-5]\d$/.test(custom)) return custom;
  const base = String(timetable.startTime ?? '').trim();
  return /^[0-2]\d:[0-5]\d$/.test(base) ? base : '07:00';
}

export function getDayPeriodDuration(
  day: WeekdayName,
  timetable: Pick<SchoolTimetable, 'periodDurationMinutes' | 'dayPeriodDurations'>,
): number {
  const custom = Number(timetable.dayPeriodDurations?.[day]);
  if (Number.isFinite(custom) && custom >= 15 && custom <= 120) {
    return Math.round(custom);
  }
  const base = Number(timetable.periodDurationMinutes);
  return Number.isFinite(base) && base >= 15 && base <= 120 ? Math.round(base) : 40;
}

export function getScheduledClasses(
  db: DatabaseState,
  timetable?: Pick<SchoolTimetable, 'scheduledClassIds'>,
): Classroom[] {
  const sorted = sortClassesNatural(db.classes);
  const selectedIds = timetable?.scheduledClassIds;
  if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
    return sorted;
  }
  const selectedSet = new Set(selectedIds);
  const filtered = sorted.filter((c) => selectedSet.has(c.id));
  return filtered.length > 0 ? filtered : sorted;
}

export function createDefaultBreaks(): TimetableBreakRule[] {
  return [
    {
      id: 'brk-istirahat-1',
      label: 'Istirahat 1',
      days: ['Senin', 'Selasa', 'Rabu', 'Kamis'],
      placement: 'after_period',
      periodNumber: 4,
      durationMinutes: 20,
      replacesTeachingPeriod: false,
    },
    {
      id: 'brk-istirahat-2',
      label: 'Istirahat 2 / Ishoma',
      days: ['Senin', 'Selasa', 'Rabu', 'Kamis'],
      placement: 'after_period',
      periodNumber: 6,
      durationMinutes: 20,
      replacesTeachingPeriod: false,
    },
    {
      id: 'brk-istirahat-jumat',
      label: 'Istirahat Jumat',
      days: ['Jumat'],
      placement: 'after_period',
      periodNumber: 2,
      durationMinutes: 15,
      replacesTeachingPeriod: false,
    },
    {
      id: 'brk-kokurikuler-jumat',
      label: 'Kegiatan Kokurikuler',
      days: ['Jumat'],
      placement: 'after_period',
      periodNumber: 5,
      durationMinutes: 70,
      replacesTeachingPeriod: false,
    },
    {
      id: 'brk-istirahat-sabtu',
      label: 'Istirahat Sabtu',
      days: ['Sabtu'],
      placement: 'after_period',
      periodNumber: 2,
      durationMinutes: 15,
      replacesTeachingPeriod: false,
    },
    {
      id: 'brk-ekskul-sabtu',
      label: 'Kegiatan Ekstrakurikuler',
      days: ['Sabtu'],
      placement: 'after_period',
      periodNumber: 5,
      durationMinutes: 90,
      replacesTeachingPeriod: false,
    },
  ];
}

export function applyStandardDayStructure(
  timetable: SchoolTimetable,
): SchoolTimetable {
  return {
    ...timetable,
    days: [...DEFAULT_TIMETABLE_DAYS],
    dayPeriodCounts: { ...DEFAULT_DAY_PERIOD_COUNTS },
    startTime: '07:00',
    periodDurationMinutes: 40,
    dayStartTimes: { ...DEFAULT_DAY_START_TIMES },
    dayPeriodDurations: { ...DEFAULT_DAY_PERIOD_DURATIONS },
    breaks: createDefaultBreaks(),
  };
}

export function suggestSubjectWeeklyJp(subject: Pick<Subject, 'kode' | 'nama'>): {
  jpPerMinggu: number;
  maxConsecutiveJp: number;
} {
  const code = (subject.kode ?? '').trim().toLowerCase();
  const name = (subject.nama ?? '').trim().toLowerCase();
  const text = `${code} ${name}`;

  if (text.includes('indonesia') || code === 'bind' || code === 'ind') {
    return { jpPerMinggu: 6, maxConsecutiveJp: 2 };
  }
  if (text.includes('matematika') || code === 'mtk' || code === 'mat') {
    return { jpPerMinggu: 5, maxConsecutiveJp: 3 };
  }
  if (
    text.includes('ilmu pengetahuan alam') ||
    /\bipa\b/.test(text) ||
    code === 'ipa'
  ) {
    return { jpPerMinggu: 5, maxConsecutiveJp: 3 };
  }
  if (
    text.includes('ilmu pengetahuan sosial') ||
    /\bips\b/.test(text) ||
    code === 'ips'
  ) {
    return { jpPerMinggu: 4, maxConsecutiveJp: 2 };
  }
  if (text.includes('inggris') || code === 'bing' || code === 'ing') {
    return { jpPerMinggu: 4, maxConsecutiveJp: 2 };
  }
  if (
    text.includes('agama') ||
    text.includes('pabp') ||
    text.includes('pai') ||
    text.includes('budi pekerti')
  ) {
    return { jpPerMinggu: 3, maxConsecutiveJp: 3 };
  }
  if (text.includes('pancasila') || text.includes('ppkn') || text.includes('pkn')) {
    return { jpPerMinggu: 3, maxConsecutiveJp: 3 };
  }
  if (text.includes('pjok') || text.includes('olahraga') || text.includes('penjas')) {
    return { jpPerMinggu: 3, maxConsecutiveJp: 3 };
  }
  if (text.includes('informatika') || code === 'inf' || code === 'tik') {
    return { jpPerMinggu: 3, maxConsecutiveJp: 3 };
  }
  if (
    text.includes('seni') ||
    text.includes('prakarya') ||
    code === 'sbk' ||
    code === 'sbd'
  ) {
    return { jpPerMinggu: 3, maxConsecutiveJp: 3 };
  }
  if (
    text.includes('daerah') ||
    text.includes('jawa') ||
    text.includes('sunda') ||
    text.includes('mulok')
  ) {
    return { jpPerMinggu: 2, maxConsecutiveJp: 2 };
  }
  if (text.includes('bimbingan') || /\bbk\b/.test(text)) {
    return { jpPerMinggu: 1, maxConsecutiveJp: 1 };
  }
  return { jpPerMinggu: 2, maxConsecutiveJp: 2 };
}

export function buildDefaultLoadsForDb(
  db: DatabaseState,
  existingLoads: TimetableSubjectLoad[] = [],
): TimetableSubjectLoad[] {
  const existingMap = new Map(
    existingLoads.map((l) => [`${l.classId}__${l.subjectId}`, l]),
  );
  const out: TimetableSubjectLoad[] = [];

  for (const cls of db.classes) {
    for (const sub of db.subjects) {
      const id = `${cls.id}__${sub.id}`;
      const existing = existingMap.get(id);
      if (existing) {
        out.push({
          ...existing,
          id,
          classId: cls.id,
          subjectId: sub.id,
          jpPerMinggu: Math.max(0, Math.min(16, Math.round(Number(existing.jpPerMinggu) || 0))),
          maxConsecutiveJp: Math.max(
            1,
            Math.min(
              MAX_TEACHER_CONSECUTIVE_IN_CLASS,
              Math.round(Number(existing.maxConsecutiveJp) || 2),
            ),
          ),
          teacherName: existing.teacherName.trim() || resolveTeacherForClassSubject(db, sub, cls.id).nama,
          teacherNip: normalizeNipValue(existing.teacherNip),
        });
      } else {
        const resolved = resolveTeacherForClassSubject(db, sub, cls.id);
        const suggested = suggestSubjectWeeklyJp(sub);
        out.push({
          id,
          classId: cls.id,
          subjectId: sub.id,
          jpPerMinggu: suggested.jpPerMinggu,
          teacherName: resolved.nama.trim() || '-',
          teacherNip: normalizeNipValue(resolved.nip),
          maxConsecutiveJp: suggested.maxConsecutiveJp,
        });
      }
    }
  }
  return out;
}

export function createInitialTimetable(db: DatabaseState): SchoolTimetable {
  return {
    days: [...DEFAULT_TIMETABLE_DAYS],
    dayPeriodCounts: { ...DEFAULT_DAY_PERIOD_COUNTS },
    startTime: '07:00',
    periodDurationMinutes: 40,
    dayStartTimes: { ...DEFAULT_DAY_START_TIMES },
    dayPeriodDurations: { ...DEFAULT_DAY_PERIOD_DURATIONS },
    scheduledClassIds: sortClassesNatural(db.classes).map((c) => c.id),
    signCity: (db.config.kota || '').trim(),
    signDate: new Date().toISOString().slice(0, 10),
    breaks: createDefaultBreaks(),
    loads: buildDefaultLoadsForDb(db),
    unavailable: [],
    slots: [],
    updatedBy: db.config.wakaKurikulum || 'Kurikulum',
    updatedAt: '',
  };
}

export function normalizeTimetableForDb(
  raw: SchoolTimetable | undefined,
  db: DatabaseState,
): SchoolTimetable {
  if (!raw) return createInitialTimetable(db);

  const validDays = (raw.days ?? []).filter((d): d is WeekdayName =>
    ALL_WEEKDAYS.includes(d),
  );
  const days: WeekdayName[] =
    validDays.length > 0 ? validDays : [...DEFAULT_TIMETABLE_DAYS];

  const dayPeriodCounts: Record<string, number> = {};
  for (const d of ALL_WEEKDAYS) {
    const val = Number(raw.dayPeriodCounts?.[d] ?? DEFAULT_DAY_PERIOD_COUNTS[d]);
    dayPeriodCounts[d] = Number.isFinite(val)
      ? Math.max(0, Math.min(14, Math.round(val)))
      : DEFAULT_DAY_PERIOD_COUNTS[d];
  }

  const startTime = /^[0-2]\d:[0-5]\d$/.test(String(raw.startTime ?? '').trim())
    ? String(raw.startTime).trim()
    : '07:00';

  const periodDurationMinutes = Math.max(
    15,
    Math.min(120, Math.round(Number(raw.periodDurationMinutes) || 40)),
  );

  const dayStartTimes: Record<string, string> = {};
  for (const d of ALL_WEEKDAYS) {
    const custom = String(raw.dayStartTimes?.[d] ?? '').trim();
    if (/^[0-2]\d:[0-5]\d$/.test(custom)) {
      dayStartTimes[d] = custom;
    }
  }

  const dayPeriodDurations: Record<string, number> = {};
  for (const d of ALL_WEEKDAYS) {
    const custom = Number(raw.dayPeriodDurations?.[d]);
    if (Number.isFinite(custom) && custom >= 15 && custom <= 120) {
      dayPeriodDurations[d] = Math.round(custom);
    }
  }

  const validClassIdSet = new Set(db.classes.map((c) => c.id));
  const scheduledClassIds = Array.isArray(raw.scheduledClassIds)
    ? Array.from(
        new Set(raw.scheduledClassIds.filter((id) => validClassIdSet.has(id))),
      )
    : [];

  const breaks: TimetableBreakRule[] = (raw.breaks ?? []).slice(0, 30).map((b, idx) => ({
    id: String(b.id || `brk-${idx + 1}`),
    label: String(b.label || 'Istirahat').trim().slice(0, 80) || 'Istirahat',
    days: Array.isArray(b.days)
      ? b.days.filter((d): d is WeekdayName => ALL_WEEKDAYS.includes(d))
      : [],
    placement: b.placement === 'before_period' ? 'before_period' : 'after_period',
    periodNumber: Math.max(1, Math.min(14, Math.round(Number(b.periodNumber) || 1))),
    durationMinutes: Math.max(5, Math.min(180, Math.round(Number(b.durationMinutes) || 15))),
    replacesTeachingPeriod: Boolean(b.replacesTeachingPeriod),
  }));

  const loads = buildDefaultLoadsForDb(db, raw.loads ?? []);

  const unavailable: TimetableTeacherUnavailable[] = (raw.unavailable ?? [])
    .filter((u) => ALL_WEEKDAYS.includes(u.day))
    .slice(0, 600)
    .map((u, idx) => ({
      id: String(u.id || `unav-${idx + 1}`),
      teacherKey: normalizeTeacherName(u.teacherName || u.teacherKey),
      teacherName: String(u.teacherName || '').trim().slice(0, 120),
      day: u.day,
      period: Math.max(0, Math.min(14, Math.round(Number(u.period) || 0))),
    }))
    .filter((u) => Boolean(u.teacherKey));

  const validClassSet = new Set(db.classes.map((c) => c.id));
  const validSubMap = new Map(db.subjects.map((s) => [s.id, s]));
  const slots: TimetableSlotEntry[] = (raw.slots ?? [])
    .filter(
      (s) =>
        validClassSet.has(s.classId) &&
        validSubMap.has(s.subjectId) &&
        ALL_WEEKDAYS.includes(s.day) &&
        Number(s.period) >= 1,
    )
    .slice(0, 3000)
    .map((s) => {
      const sub = validSubMap.get(s.subjectId)!;
      const period = Math.max(1, Math.min(14, Math.round(Number(s.period))));
      return {
        id: `${s.classId}__${s.day}__${period}`,
        classId: s.classId,
        day: s.day,
        period,
        subjectId: sub.id,
        subjectKode: sub.kode || s.subjectKode,
        subjectNama: sub.nama || s.subjectNama,
        teacherName: String(s.teacherName || sub.guruPengampu || '-').trim().slice(0, 120),
        teacherNip: normalizeNipValue(s.teacherNip ?? sub.nipGuru),
        locked: Boolean(s.locked),
      };
    });

  return {
    days,
    dayPeriodCounts,
    startTime,
    periodDurationMinutes,
    dayStartTimes,
    dayPeriodDurations,
    scheduledClassIds,
    signCity: String(raw.signCity ?? db.config.kota ?? '').trim().slice(0, 80),
    signDate: String(raw.signDate ?? '').trim().slice(0, 20),
    breaks,
    loads,
    unavailable,
    slots,
    updatedBy: raw.updatedBy ?? '',
    updatedAt: raw.updatedAt ?? '',
  };
}

export function parseTimeToMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return 7 * 60;
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return h * 60 + min;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface DayTimelineItem {
  id: string;
  kind: 'period' | 'break';
  day: WeekdayName;
  periodNumber?: number;
  breakRule?: TimetableBreakRule;
  startMinutes: number;
  endMinutes: number;
  timeLabel: string;
  isTeachingSlot: boolean;
}

export function getBreaksForDay(
  day: WeekdayName,
  breaks: TimetableBreakRule[],
): TimetableBreakRule[] {
  return breaks.filter((b) => b.days.length === 0 || b.days.includes(day));
}

export function buildDayTimeline(
  day: WeekdayName,
  timetable: Pick<
    SchoolTimetable,
    | 'dayPeriodCounts'
    | 'startTime'
    | 'periodDurationMinutes'
    | 'dayStartTimes'
    | 'dayPeriodDurations'
    | 'breaks'
  >,
): DayTimelineItem[] {
  const maxPeriods = Math.max(0, Math.min(14, Number(timetable.dayPeriodCounts?.[day] ?? 0)));
  if (maxPeriods === 0) return [];

  const jpDuration = getDayPeriodDuration(day, timetable);
  const dayBreaks = getBreaksForDay(day, timetable.breaks ?? []);
  let cursor = parseTimeToMinutes(getDayStartTime(day, timetable));
  const items: DayTimelineItem[] = [];

  for (let p = 1; p <= maxPeriods; p++) {
    const replacingBreak = dayBreaks.find(
      (b) => b.replacesTeachingPeriod && b.periodNumber === p,
    );
    const beforeBreaks = dayBreaks.filter(
      (b) => !b.replacesTeachingPeriod && b.placement === 'before_period' && b.periodNumber === p,
    );
    const afterBreaks = dayBreaks.filter(
      (b) => !b.replacesTeachingPeriod && b.placement === 'after_period' && b.periodNumber === p,
    );

    for (const br of beforeBreaks) {
      const dur = Math.max(5, Number(br.durationMinutes) || 15);
      const start = cursor;
      const end = cursor + dur;
      cursor = end;
      items.push({
        id: `${day}-brk-before-${p}-${br.id}`,
        kind: 'break',
        day,
        breakRule: br,
        startMinutes: start,
        endMinutes: end,
        timeLabel: `${formatMinutesToHHMM(start)} - ${formatMinutesToHHMM(end)}`,
        isTeachingSlot: false,
      });
    }

    if (replacingBreak) {
      const dur = Math.max(5, Number(replacingBreak.durationMinutes) || jpDuration);
      const start = cursor;
      const end = cursor + dur;
      cursor = end;
      items.push({
        id: `${day}-p-${p}-replaced-${replacingBreak.id}`,
        kind: 'break',
        day,
        periodNumber: p,
        breakRule: replacingBreak,
        startMinutes: start,
        endMinutes: end,
        timeLabel: `${formatMinutesToHHMM(start)} - ${formatMinutesToHHMM(end)}`,
        isTeachingSlot: false,
      });
    } else {
      const start = cursor;
      const end = cursor + jpDuration;
      cursor = end;
      items.push({
        id: `${day}-p-${p}`,
        kind: 'period',
        day,
        periodNumber: p,
        startMinutes: start,
        endMinutes: end,
        timeLabel: `${formatMinutesToHHMM(start)} - ${formatMinutesToHHMM(end)}`,
        isTeachingSlot: true,
      });
    }

    for (const br of afterBreaks) {
      const dur = Math.max(5, Number(br.durationMinutes) || 15);
      const start = cursor;
      const end = cursor + dur;
      cursor = end;
      items.push({
        id: `${day}-brk-after-${p}-${br.id}`,
        kind: 'break',
        day,
        breakRule: br,
        startMinutes: start,
        endMinutes: end,
        timeLabel: `${formatMinutesToHHMM(start)} - ${formatMinutesToHHMM(end)}`,
        isTeachingSlot: false,
      });
    }
  }

  return items;
}

export function getTeachingPeriodsForDay(
  day: WeekdayName,
  timetable: Pick<
    SchoolTimetable,
    | 'dayPeriodCounts'
    | 'startTime'
    | 'periodDurationMinutes'
    | 'dayStartTimes'
    | 'dayPeriodDurations'
    | 'breaks'
  >,
): number[] {
  return buildDayTimeline(day, timetable)
    .filter((item) => item.kind === 'period' && item.isTeachingSlot && item.periodNumber)
    .map((item) => item.periodNumber!);
}

export function getBreakAfterPeriod(
  day: WeekdayName,
  periodNumber: number,
  breaks: TimetableBreakRule[],
): TimetableBreakRule[] {
  return getBreaksForDay(day, breaks).filter(
    (b) => !b.replacesTeachingPeriod && b.placement === 'after_period' && b.periodNumber === periodNumber,
  );
}

export function buildPeriodTimeLookup(
  day: WeekdayName,
  timetable: Pick<
    SchoolTimetable,
    | 'dayPeriodCounts'
    | 'startTime'
    | 'periodDurationMinutes'
    | 'dayStartTimes'
    | 'dayPeriodDurations'
    | 'breaks'
  >,
): Map<number, DayTimelineItem> {
  const map = new Map<number, DayTimelineItem>();
  for (const item of buildDayTimeline(day, timetable)) {
    if (item.periodNumber !== undefined) {
      map.set(item.periodNumber, item);
    }
  }
  return map;
}

export interface UnifiedPeriodGridRow {
  rowType: 'period' | 'break';
  periodNumber?: number;
  label: string;
  timeByDay: Map<WeekdayName, string>;
  isSpecialActivity?: boolean;
}

export function isSpecialActivityBreakLabel(label: string): boolean {
  const low = (label || '').toLowerCase();
  return (
    low.includes('kokurikuler') ||
    low.includes('ekstrakurikuler') ||
    low.includes('ekskul') ||
    low.includes('pramuka') ||
    low.includes('p5')
  );
}

export function buildUnifiedGridRowsForDays(
  timetable: SchoolTimetable,
  days: WeekdayName[],
): UnifiedPeriodGridRow[] {
  if (days.length === 0) return [];
  const maxP = Math.max(
    0,
    ...days.map((d) => Number(timetable.dayPeriodCounts?.[d] ?? 0)),
  );
  if (maxP === 0) return [];

  const rows: UnifiedPeriodGridRow[] = [];

  const beforeOneLabels = new Set<string>();
  for (const d of days) {
    for (const br of getBreaksForDay(d, timetable.breaks)) {
      if (
        !br.replacesTeachingPeriod &&
        br.placement === 'before_period' &&
        br.periodNumber === 1
      ) {
        beforeOneLabels.add(br.label);
      }
    }
  }
  for (const label of beforeOneLabels) {
    const timeByDay = new Map<WeekdayName, string>();
    for (const d of days) {
      const timeline = buildDayTimeline(d, timetable);
      const item = timeline.find(
        (t) =>
          t.kind === 'break' &&
          t.breakRule?.label === label &&
          t.breakRule?.placement === 'before_period' &&
          t.breakRule?.periodNumber === 1,
      );
      if (item) timeByDay.set(d, item.timeLabel);
    }
    rows.push({
      rowType: 'break',
      label,
      timeByDay,
      isSpecialActivity: isSpecialActivityBreakLabel(label),
    });
  }

  for (let p = 1; p <= maxP; p++) {
    const timeByDay = new Map<WeekdayName, string>();
    for (const d of days) {
      const lookup = buildPeriodTimeLookup(d, timetable);
      const item = lookup.get(p);
      if (item) {
        timeByDay.set(
          d,
          item.isTeachingSlot
            ? item.timeLabel
            : `${item.timeLabel} (${item.breakRule?.label ?? 'Kegiatan'})`,
        );
      }
    }
    rows.push({
      rowType: 'period',
      periodNumber: p,
      label: `Jam ke-${p}`,
      timeByDay,
    });

    const afterLabels = new Set<string>();
    for (const d of days) {
      for (const br of getBreakAfterPeriod(d, p, timetable.breaks)) {
        afterLabels.add(br.label);
      }
    }
    for (const label of afterLabels) {
      const breakTimes = new Map<WeekdayName, string>();
      for (const d of days) {
        const timeline = buildDayTimeline(d, timetable);
        const item = timeline.find(
          (t) =>
            t.kind === 'break' &&
            t.breakRule?.label === label &&
            t.breakRule?.placement === 'after_period' &&
            t.breakRule?.periodNumber === p,
        );
        if (item) breakTimes.set(d, item.timeLabel);
      }
      rows.push({
        rowType: 'break',
        label,
        timeByDay: breakTimes,
        isSpecialActivity: isSpecialActivityBreakLabel(label),
      });
    }
  }

  return rows;
}

export interface DayGroupSection {
  key: 'senin_kamis' | 'jumat' | 'sabtu';
  title: string;
  subtitle: string;
  days: WeekdayName[];
  rows: UnifiedPeriodGridRow[];
}

export function buildScheduleDaySections(
  timetable: SchoolTimetable,
): DayGroupSection[] {
  const sections: DayGroupSection[] = [];
  const skDays = timetable.days.filter((d) => SENIN_KAMIS_DAYS.includes(d));
  if (skDays.length > 0) {
    sections.push({
      key: 'senin_kamis',
      title: 'Senin – Kamis',
      subtitle: 'Jadwal reguler seragam (struktur & jam pelajaran sama)',
      days: skDays,
      rows: buildUnifiedGridRowsForDays(timetable, skDays),
    });
  }
  if (timetable.days.includes('Jumat')) {
    sections.push({
      key: 'jumat',
      title: 'Jumat',
      subtitle: 'Jadwal khusus hari Jumat · dilengkapi kegiatan kokurikuler',
      days: ['Jumat'],
      rows: buildUnifiedGridRowsForDays(timetable, ['Jumat']),
    });
  }
  if (timetable.days.includes('Sabtu')) {
    sections.push({
      key: 'sabtu',
      title: 'Sabtu',
      subtitle: 'Jadwal khusus hari Sabtu · dilengkapi kegiatan ekstrakurikuler',
      days: ['Sabtu'],
      rows: buildUnifiedGridRowsForDays(timetable, ['Sabtu']),
    });
  }
  return sections;
}

export function isTeacherUnavailableAt(
  unavailable: TimetableTeacherUnavailable[],
  teacherName: string,
  day: WeekdayName,
  period: number,
): boolean {
  const key = normalizeTeacherName(teacherName);
  if (!key) return false;
  return unavailable.some(
    (u) =>
      u.teacherKey === key &&
      u.day === day &&
      (u.period === 0 || u.period === period),
  );
}

export interface TimetableConflictItem {
  id: string;
  type:
    | 'teacher_clash'
    | 'class_clash'
    | 'teacher_consecutive_class'
    | 'invalid_period'
    | 'teacher_unavailable'
    | 'pjok_priority';
  severity: 'error' | 'warning';
  day: WeekdayName;
  period: number;
  message: string;
  slotIds: string[];
  classIds: string[];
  teacherName?: string;
}

export interface ClassLoadFulfillment {
  classId: string;
  classNama: string;
  subjectId: string;
  subjectNama: string;
  subjectKode: string;
  teacherName: string;
  targetJp: number;
  scheduledJp: number;
  diff: number;
}

export interface TeacherWorkloadSummary {
  teacherKey: string;
  teacherName: string;
  teacherNip: string;
  targetJp: number;
  scheduledJp: number;
  classNames: string[];
  subjectNames: string[];
  activeDays: WeekdayName[];
}

export interface TimetableAnalysisResult {
  conflicts: TimetableConflictItem[];
  teacherClashesCount: number;
  classClashesCount: number;
  teacherConsecutiveViolationsCount: number;
  unavailableViolationsCount: number;
  invalidPeriodCount: number;
  pjokTotalCount: number;
  pjokMorningCount: number;
  pjokOutsideCount: number;
  scheduledClassCount: number;
  loadFulfillments: ClassLoadFulfillment[];
  unfulfilledLoads: ClassLoadFulfillment[];
  teacherWorkloads: TeacherWorkloadSummary[];
  totalTargetJp: number;
  totalScheduledJp: number;
}

export function analyzeTimetable(
  timetable: SchoolTimetable,
  db: DatabaseState,
): TimetableAnalysisResult {
  const scheduledClasses = getScheduledClasses(db, timetable);
  const scheduledClassSet = new Set(scheduledClasses.map((c) => c.id));
  const classMap = new Map(db.classes.map((c) => [c.id, c]));
  const subjectMap = new Map(db.subjects.map((s) => [s.id, s]));

  const scopedSlots = timetable.slots.filter((s) => scheduledClassSet.has(s.classId));
  const scopedLoads = timetable.loads.filter((l) => scheduledClassSet.has(l.classId));

  const teachingPeriodCache = new Map<WeekdayName, Set<number>>();
  for (const day of timetable.days) {
    teachingPeriodCache.set(day, new Set(getTeachingPeriodsForDay(day, timetable)));
  }

  const conflicts: TimetableConflictItem[] = [];
  const byTeacherSlot = new Map<string, TimetableSlotEntry[]>();
  const byClassSlot = new Map<string, TimetableSlotEntry[]>();
  let pjokTotalCount = 0;
  let pjokMorningCount = 0;
  let pjokOutsideCount = 0;

  for (const slot of scopedSlots) {
    const allowedSet = teachingPeriodCache.get(slot.day);
    if (!allowedSet || !allowedSet.has(slot.period)) {
      const clsName = classMap.get(slot.classId)?.nama ?? slot.classId;
      conflicts.push({
        id: `inv-${slot.id}`,
        type: 'invalid_period',
        severity: 'error',
        day: slot.day,
        period: slot.period,
        message: `Slot kelas ${clsName} (${slot.subjectKode}) berada di ${slot.day} Jam ke-${slot.period} yang non-aktif / jam kegiatan non-mapel.`,
        slotIds: [slot.id],
        classIds: [slot.classId],
      });
    }

    const tKey = normalizeTeacherName(slot.teacherName);
    if (tKey) {
      const k = `${tKey}__${slot.day}__${slot.period}`;
      const list = byTeacherSlot.get(k) ?? [];
      list.push(slot);
      byTeacherSlot.set(k, list);

      if (isTeacherUnavailableAt(timetable.unavailable, slot.teacherName, slot.day, slot.period)) {
        const clsName = classMap.get(slot.classId)?.nama ?? slot.classId;
        conflicts.push({
          id: `unav-${slot.id}`,
          type: 'teacher_unavailable',
          severity: 'warning',
          day: slot.day,
          period: slot.period,
          message: `${slot.teacherName} dijadwalkan di kelas ${clsName} (${slot.day} Jam ke-${slot.period}) pada waktu kegiatan MGMP.`,
          slotIds: [slot.id],
          classIds: [slot.classId],
          teacherName: slot.teacherName,
        });
      }
    }

    if (isPjokSubject({ kode: slot.subjectKode, nama: slot.subjectNama })) {
      pjokTotalCount += 1;
      if (slot.period <= PJOK_PREFERRED_MAX_PERIOD) {
        pjokMorningCount += 1;
      } else {
        pjokOutsideCount += 1;
        const clsName = classMap.get(slot.classId)?.nama ?? slot.classId;
        conflicts.push({
          id: `pjok-${slot.id}`,
          type: 'pjok_priority',
          severity: 'warning',
          day: slot.day,
          period: slot.period,
          message: `PENJASKES/PJOK kelas ${clsName} berada di ${slot.day} Jam ke-${slot.period} (di luar prioritas Jam 1–${PJOK_PREFERRED_MAX_PERIOD}).`,
          slotIds: [slot.id],
          classIds: [slot.classId],
          teacherName: slot.teacherName,
        });
      }
    }

    const cKey = `${slot.classId}__${slot.day}__${slot.period}`;
    const cList = byClassSlot.get(cKey) ?? [];
    cList.push(slot);
    byClassSlot.set(cKey, cList);
  }

  let teacherClashesCount = 0;
  for (const [, list] of byTeacherSlot.entries()) {
    const distinctClasses = Array.from(new Set(list.map((s) => s.classId)));
    if (list.length > 1 && distinctClasses.length > 1) {
      teacherClashesCount += 1;
      const sample = list[0];
      const clsNames = [...list]
        .sort((a, b) => {
          const ca = classMap.get(a.classId);
          const cb = classMap.get(b.classId);
          if (ca && cb) return compareClasses(ca, cb);
          return compareClassNames(ca?.nama ?? a.classId, cb?.nama ?? b.classId);
        })
        .map((s) => `${classMap.get(s.classId)?.nama ?? s.classId} (${s.subjectKode})`)
        .join(' & ');
      conflicts.push({
        id: `tclash-${sample.day}-${sample.period}-${normalizeTeacherName(sample.teacherName)}`,
        type: 'teacher_clash',
        severity: 'error',
        day: sample.day,
        period: sample.period,
        message: `Bentrok Guru: ${sample.teacherName} terjadwal bersamaan di ${clsNames} pada ${sample.day} Jam ke-${sample.period}.`,
        slotIds: list.map((s) => s.id),
        classIds: distinctClasses,
        teacherName: sample.teacherName,
      });
    }
  }

  let classClashesCount = 0;
  for (const [, list] of byClassSlot.entries()) {
    if (list.length > 1) {
      classClashesCount += 1;
      const sample = list[0];
      const clsName = classMap.get(sample.classId)?.nama ?? sample.classId;
      conflicts.push({
        id: `cclash-${sample.classId}-${sample.day}-${sample.period}`,
        type: 'class_clash',
        severity: 'error',
        day: sample.day,
        period: sample.period,
        message: `Bentrok Kelas ${clsName} pada ${sample.day} Jam ke-${sample.period} (${list.map((s) => s.subjectKode).join(' & ')}).`,
        slotIds: list.map((s) => s.id),
        classIds: [sample.classId],
      });
    }
  }

  // Detect same teacher teaching >= 4 consecutive periods in the same class on the same day (even across different subjects)
  let teacherConsecutiveViolationsCount = 0;
  const byTeacherClassDay = new Map<string, TimetableSlotEntry[]>();
  for (const slot of scopedSlots) {
    const tKey = normalizeTeacherName(slot.teacherName);
    if (!tKey) continue;
    const key = `${slot.classId}__${tKey}__${slot.day}`;
    const list = byTeacherClassDay.get(key) ?? [];
    list.push(slot);
    byTeacherClassDay.set(key, list);
  }
  for (const [groupKey, list] of byTeacherClassDay.entries()) {
    const sortedByPeriod = [...list].sort((a, b) => a.period - b.period);
    // Deduplicate same period number in case of a class clash
    const uniqueByPeriod: TimetableSlotEntry[] = [];
    for (const s of sortedByPeriod) {
      if (
        uniqueByPeriod.length === 0 ||
        uniqueByPeriod[uniqueByPeriod.length - 1].period !== s.period
      ) {
        uniqueByPeriod.push(s);
      }
    }
    let runStart = 0;
    while (runStart < uniqueByPeriod.length) {
      let runEnd = runStart;
      while (
        runEnd + 1 < uniqueByPeriod.length &&
        uniqueByPeriod[runEnd + 1].period === uniqueByPeriod[runEnd].period + 1
      ) {
        runEnd += 1;
      }
      const run = uniqueByPeriod.slice(runStart, runEnd + 1);
      if (run.length > MAX_TEACHER_CONSECUTIVE_IN_CLASS) {
        teacherConsecutiveViolationsCount += 1;
        const first = run[0];
        const last = run[run.length - 1];
        const clsName = classMap.get(first.classId)?.nama ?? first.classId;
        const uniqueSubjectCodes = Array.from(new Set(run.map((s) => s.subjectKode)));
        conflicts.push({
          id: `tconsec-${groupKey}-${first.period}-${last.period}`,
          type: 'teacher_consecutive_class',
          severity: 'error',
          day: first.day,
          period: first.period,
          message: `Guru ${first.teacherName} mengajar ${run.length} JP berurutan di kelas ${clsName} pada ${first.day} Jam ke-${first.period}–${last.period} (${uniqueSubjectCodes.join(' + ')}). Maksimal ${MAX_TEACHER_CONSECUTIVE_IN_CLASS} JP berurutan dalam satu kelas.`,
          slotIds: run.map((s) => s.id),
          classIds: [first.classId],
          teacherName: first.teacherName,
        });
      }
      runStart = runEnd + 1;
    }
  }

  const scheduledCounts = new Map<string, number>();
  for (const s of scopedSlots) {
    const k = `${s.classId}__${s.subjectId}`;
    scheduledCounts.set(k, (scheduledCounts.get(k) ?? 0) + 1);
  }

  const loadFulfillments: ClassLoadFulfillment[] = [];
  let totalTargetJp = 0;
  let totalScheduledJp = 0;

  for (const load of scopedLoads) {
    const cls = classMap.get(load.classId);
    const sub = subjectMap.get(load.subjectId);
    if (!cls || !sub) continue;
    const scheduledJp = scheduledCounts.get(`${cls.id}__${sub.id}`) ?? 0;
    if (load.jpPerMinggu === 0 && scheduledJp === 0) continue;

    totalTargetJp += load.jpPerMinggu;
    totalScheduledJp += scheduledJp;

    loadFulfillments.push({
      classId: cls.id,
      classNama: cls.nama,
      subjectId: sub.id,
      subjectNama: sub.nama,
      subjectKode: sub.kode,
      teacherName: load.teacherName,
      targetJp: load.jpPerMinggu,
      scheduledJp,
      diff: scheduledJp - load.jpPerMinggu,
    });
  }

  // Also include extra scheduled slots not in load table
  for (const [pairKey, count] of scheduledCounts.entries()) {
    const hasLoad = scopedLoads.some((l) => `${l.classId}__${l.subjectId}` === pairKey && l.jpPerMinggu > 0);
    if (!hasLoad && count > 0) {
      const [cid, sid] = pairKey.split('__');
      const cls = classMap.get(cid);
      const sub = subjectMap.get(sid);
      if (cls && sub) {
        totalScheduledJp += count;
        loadFulfillments.push({
          classId: cls.id,
          classNama: cls.nama,
          subjectId: sub.id,
          subjectNama: sub.nama,
          subjectKode: sub.kode,
          teacherName: sub.guruPengampu,
          targetJp: 0,
          scheduledJp: count,
          diff: count,
        });
      }
    }
  }

  const teacherMap = new Map<
    string,
    {
      teacherKey: string;
      teacherName: string;
      teacherNip: string;
      targetJp: number;
      scheduledJp: number;
      classSet: Set<string>;
      subjectSet: Set<string>;
      daySet: Set<WeekdayName>;
    }
  >();

  for (const load of scopedLoads) {
    if (load.jpPerMinggu <= 0) continue;
    const cls = classMap.get(load.classId);
    const sub = subjectMap.get(load.subjectId);
    if (!cls || !sub) continue;
    const tName = load.teacherName.trim() || '-';
    const tKey = normalizeTeacherName(tName) || `unnamed:${sub.id}`;
    const entry = teacherMap.get(tKey) ?? {
      teacherKey: tKey,
      teacherName: tName,
      teacherNip: load.teacherNip,
      targetJp: 0,
      scheduledJp: 0,
      classSet: new Set<string>(),
      subjectSet: new Set<string>(),
      daySet: new Set<WeekdayName>(),
    };
    if (!entry.teacherNip && load.teacherNip) entry.teacherNip = load.teacherNip;
    entry.targetJp += load.jpPerMinggu;
    entry.classSet.add(cls.nama);
    entry.subjectSet.add(sub.nama);
    teacherMap.set(tKey, entry);
  }

  for (const s of scopedSlots) {
    const tName = s.teacherName.trim() || '-';
    const tKey = normalizeTeacherName(tName) || `unnamed:${s.subjectId}`;
    const entry = teacherMap.get(tKey) ?? {
      teacherKey: tKey,
      teacherName: tName,
      teacherNip: s.teacherNip,
      targetJp: 0,
      scheduledJp: 0,
      classSet: new Set<string>(),
      subjectSet: new Set<string>(),
      daySet: new Set<WeekdayName>(),
    };
    entry.scheduledJp += 1;
    const cls = classMap.get(s.classId);
    if (cls) entry.classSet.add(cls.nama);
    entry.subjectSet.add(s.subjectNama);
    entry.daySet.add(s.day);
    teacherMap.set(tKey, entry);
  }

  const dayIndex = new Map(ALL_WEEKDAYS.map((d, i) => [d, i]));
  const teacherWorkloads: TeacherWorkloadSummary[] = Array.from(teacherMap.values())
    .map((e) => ({
      teacherKey: e.teacherKey,
      teacherName: e.teacherName,
      teacherNip: e.teacherNip,
      targetJp: e.targetJp,
      scheduledJp: e.scheduledJp,
      classNames: Array.from(e.classSet).sort(compareClassNames),
      subjectNames: Array.from(e.subjectSet).sort((a, b) => a.localeCompare(b, 'id')),
      activeDays: Array.from(e.daySet).sort(
        (a, b) => (dayIndex.get(a) ?? 99) - (dayIndex.get(b) ?? 99),
      ),
    }))
    .sort((a, b) => a.teacherName.localeCompare(b.teacherName, 'id'));

  return {
    conflicts,
    teacherClashesCount,
    classClashesCount,
    teacherConsecutiveViolationsCount,
    unavailableViolationsCount: conflicts.filter((c) => c.type === 'teacher_unavailable').length,
    invalidPeriodCount: conflicts.filter((c) => c.type === 'invalid_period').length,
    pjokTotalCount,
    pjokMorningCount,
    pjokOutsideCount,
    scheduledClassCount: scheduledClasses.length,
    loadFulfillments,
    unfulfilledLoads: loadFulfillments.filter((l) => l.diff !== 0),
    teacherWorkloads,
    totalTargetJp,
    totalScheduledJp,
  };
}

export interface UnplacedBlockReport {
  classId: string;
  classNama: string;
  subjectId: string;
  subjectNama: string;
  teacherName: string;
  missingJp: number;
  reason: string;
}

export interface GenerateTimetableResult {
  slots: TimetableSlotEntry[];
  unplaced: UnplacedBlockReport[];
  attemptsUsed: number;
  durationMs: number;
}

interface PendingChunk {
  chunkId: string;
  classId: string;
  subjectId: string;
  subjectKode: string;
  subjectNama: string;
  teacherName: string;
  teacherKey: string;
  teacherNip: string;
  length: number;
  difficulty: number;
  isPjok: boolean;
}

function buildMeetingChunks(remainingJp: number, maxConsecutive: number): number[] {
  if (remainingJp <= 0) return [];
  const cap = Math.max(1, Math.min(MAX_TEACHER_CONSECUTIVE_IN_CLASS, maxConsecutive || 2));
  const chunks: number[] = [];
  let left = remainingJp;

  if (cap === 1) {
    while (left > 0) {
      chunks.push(1);
      left -= 1;
    }
    return chunks;
  }

  // Prefer natural school blocks: e.g. 6 with cap 2 => [2,2,2]; 5 with cap 3 => [3,2]; 5 with cap 2 => [2,2,1]
  while (left > 0) {
    if (left === 4 && cap >= 2) {
      chunks.push(2, 2);
      left = 0;
    } else if (left === 5 && cap >= 3) {
      chunks.push(3, 2);
      left = 0;
    } else if (left >= cap) {
      chunks.push(cap);
      left -= cap;
    } else {
      chunks.push(left);
      left = 0;
    }
  }
  return chunks;
}

export function generateConflictFreeTimetable(
  timetable: SchoolTimetable,
  db: DatabaseState,
  options?: {
    preserveLocked?: boolean;
    seedOffset?: number;
  },
): GenerateTimetableResult {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const preserveLocked = options?.preserveLocked !== false;
  const seedBase = (options?.seedOffset ?? 0) + 1;

  const scheduledClasses = getScheduledClasses(db, timetable);
  const scheduledClassSet = new Set(scheduledClasses.map((c) => c.id));
  const scopedLoads = timetable.loads.filter((l) => scheduledClassSet.has(l.classId));
  const classMap = new Map(db.classes.map((c) => [c.id, c]));
  const subjectMap = new Map(db.subjects.map((s) => [s.id, s]));

  // Build valid teaching periods per active day + track breaks that divide periods
  const activeDays = timetable.days.filter((d) => getTeachingPeriodsForDay(d, timetable).length > 0);
  const teachingPeriodsByDay = new Map<WeekdayName, number[]>();
  const breakBetweenSet = new Set<string>(); // `${day}__${period}` means break sits right AFTER period

  for (const day of activeDays) {
    const periods = getTeachingPeriodsForDay(day, timetable);
    teachingPeriodsByDay.set(day, periods);
    for (const p of periods) {
      if (getBreakAfterPeriod(day, p, timetable.breaks).length > 0) {
        breakBetweenSet.add(`${day}__${p}`);
      }
    }
  }

  const totalWeeklySlotsPerClass = Array.from(teachingPeriodsByDay.values()).reduce(
    (sum, arr) => sum + arr.length,
    0,
  );

  // Extract valid locked slots if preserveLocked (only for scheduled classes)
  const lockedSlots: TimetableSlotEntry[] = [];
  if (preserveLocked) {
    const seenClassSlot = new Set<string>();
    const seenTeacherSlot = new Set<string>();
    for (const slot of timetable.slots) {
      if (!slot.locked) continue;
      if (!scheduledClassSet.has(slot.classId)) continue;
      const dayPeriods = teachingPeriodsByDay.get(slot.day);
      if (!dayPeriods || !dayPeriods.includes(slot.period)) continue;
      const csKey = `${slot.classId}__${slot.day}__${slot.period}`;
      const tKey = normalizeTeacherName(slot.teacherName);
      const tsKey = tKey ? `${tKey}__${slot.day}__${slot.period}` : '';
      if (seenClassSlot.has(csKey)) continue;
      if (tsKey && seenTeacherSlot.has(tsKey)) continue;
      seenClassSlot.add(csKey);
      if (tsKey) seenTeacherSlot.add(tsKey);
      lockedSlots.push({ ...slot, locked: true });
    }
  }

  const lockedCountByPair = new Map<string, number>();
  for (const s of lockedSlots) {
    const pk = `${s.classId}__${s.subjectId}`;
    lockedCountByPair.set(pk, (lockedCountByPair.get(pk) ?? 0) + 1);
  }

  // Compute teacher & class total demand for constraint tightness heuristic
  const teacherTotalDemand = new Map<string, number>();
  const classTotalDemand = new Map<string, number>();
  for (const load of scopedLoads) {
    if (load.jpPerMinggu <= 0) continue;
    const tKey = normalizeTeacherName(load.teacherName);
    if (tKey) {
      teacherTotalDemand.set(tKey, (teacherTotalDemand.get(tKey) ?? 0) + load.jpPerMinggu);
    }
    classTotalDemand.set(load.classId, (classTotalDemand.get(load.classId) ?? 0) + load.jpPerMinggu);
  }

  // Build pending chunks
  const baseChunks: PendingChunk[] = [];
  for (const load of scopedLoads) {
    if (load.jpPerMinggu <= 0) continue;
    const cls = classMap.get(load.classId);
    const sub = subjectMap.get(load.subjectId);
    if (!cls || !sub) continue;

    const alreadyLocked = lockedCountByPair.get(`${cls.id}__${sub.id}`) ?? 0;
    const remaining = Math.max(0, load.jpPerMinggu - alreadyLocked);
    if (remaining === 0) continue;

    const tName = load.teacherName.trim() || sub.guruPengampu || '-';
    const tKey = normalizeTeacherName(tName);
    const chunks = buildMeetingChunks(remaining, load.maxConsecutiveJp);
    const tDemand = tKey ? teacherTotalDemand.get(tKey) ?? 0 : 0;
    const cDemand = classTotalDemand.get(cls.id) ?? 0;
    const pjok = isPjokSubject(sub);

    chunks.forEach((len, idx) => {
      baseChunks.push({
        chunkId: `${cls.id}__${sub.id}__${idx}`,
        classId: cls.id,
        subjectId: sub.id,
        subjectKode: sub.kode || sub.nama.slice(0, 4).toUpperCase(),
        subjectNama: sub.nama,
        teacherName: tName,
        teacherKey: tKey,
        teacherNip: normalizeNipValue(load.teacherNip || sub.nipGuru),
        length: len,
        // Prioritize PENJASKES/PJOK chunks first while morning slots 1-4 are wide open
        difficulty: (pjok ? 360 : 0) + len * 100 + tDemand * 4 + cDemand,
        isPjok: pjok,
      });
    });
  }

  // Fast deterministic PRNG per attempt
  const createRng = (seed: number) => {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  };

  interface AttemptResult {
    slots: TimetableSlotEntry[];
    unplacedChunks: PendingChunk[];
    softPenalty: number;
  }

  const runAttempt = (attemptIdx: number): AttemptResult => {
    const rng = createRng((attemptIdx + 1) * 7919 + seedBase * 104729);
    const classOcc = new Set<string>();
    const teacherOcc = new Set<string>();
    const teacherClassDayOcc = new Map<string, Set<number>>();
    const slots: TimetableSlotEntry[] = [...lockedSlots];
    const placedRecords: Array<{
      chunk: PendingChunk;
      day: WeekdayName;
      periods: number[];
    }> = [];

    const addTeacherClassDayOcc = (
      classId: string,
      teacherKey: string,
      day: WeekdayName,
      period: number,
    ) => {
      if (!teacherKey) return;
      const key = `${classId}__${teacherKey}__${day}`;
      let set = teacherClassDayOcc.get(key);
      if (!set) {
        set = new Set<number>();
        teacherClassDayOcc.set(key, set);
      }
      set.add(period);
    };

    const removeTeacherClassDayOcc = (
      classId: string,
      teacherKey: string,
      day: WeekdayName,
      period: number,
    ) => {
      if (!teacherKey) return;
      const key = `${classId}__${teacherKey}__${day}`;
      const set = teacherClassDayOcc.get(key);
      if (!set) return;
      set.delete(period);
      if (set.size === 0) teacherClassDayOcc.delete(key);
    };

    const getMaxConsecutiveRunForPlacement = (
      classId: string,
      teacherKey: string,
      day: WeekdayName,
      periods: number[],
    ): number => {
      if (!teacherKey || periods.length === 0) return 0;
      const existing = teacherClassDayOcc.get(`${classId}__${teacherKey}__${day}`);
      const combined = new Set<number>(existing);
      for (const p of periods) combined.add(p);
      const sorted = Array.from(combined).sort((a, b) => a - b);
      let maxRun = 1;
      let curRun = 1;
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] === sorted[i - 1] + 1) {
          curRun += 1;
          if (curRun > maxRun) maxRun = curRun;
        } else {
          curRun = 1;
        }
      }
      return maxRun;
    };

    for (const s of lockedSlots) {
      classOcc.add(`${s.classId}__${s.day}__${s.period}`);
      const tk = normalizeTeacherName(s.teacherName);
      if (tk) {
        teacherOcc.add(`${tk}__${s.day}__${s.period}`);
        addTeacherClassDayOcc(s.classId, tk, s.day, s.period);
      }
    }

    const canPlacePeriods = (
      classId: string,
      teacherKey: string,
      teacherName: string,
      day: WeekdayName,
      periods: number[],
    ): boolean => {
      for (const p of periods) {
        if (classOcc.has(`${classId}__${day}__${p}`)) return false;
        if (teacherKey && teacherOcc.has(`${teacherKey}__${day}__${p}`)) return false;
        if (
          teacherName &&
          isTeacherUnavailableAt(timetable.unavailable, teacherName, day, p)
        ) {
          return false;
        }
      }
      // Hard rule: same teacher may not teach 4+ consecutive periods in the same class on the same day (even across different subjects)
      if (
        teacherKey &&
        getMaxConsecutiveRunForPlacement(classId, teacherKey, day, periods) >
          MAX_TEACHER_CONSECUTIVE_IN_CLASS
      ) {
        return false;
      }
      return true;
    };

    const scoreCandidate = (
      chunk: PendingChunk,
      day: WeekdayName,
      periods: number[],
    ): number => {
      let penalty = 0;

      // Strong priority: place PENJASKES / PJOK in periods 1-4
      if (chunk.isPjok) {
        let outsideMorning = 0;
        for (const p of periods) {
          if (p > PJOK_PREFERRED_MAX_PERIOD) {
            outsideMorning += 1;
            penalty += 600 + (p - PJOK_PREFERRED_MAX_PERIOD) * 35;
          }
        }
        if (outsideMorning === 0) {
          penalty += periods[0] * 1.2;
        }
      }

      // Check break crossing inside contiguous periods
      for (let i = 0; i < periods.length - 1; i++) {
        if (breakBetweenSet.has(`${day}__${periods[i]}`)) {
          penalty += 18;
        }
      }

      // Check if class already has this subject on this day
      const sameSubjectOnDay = slots.filter(
        (s) => s.classId === chunk.classId && s.day === day && s.subjectId === chunk.subjectId,
      ).length;
      if (sameSubjectOnDay > 0) {
        penalty += 60 * sameSubjectOnDay;
      }

      // Balance class daily load
      const classDayCount = slots.filter(
        (s) => s.classId === chunk.classId && s.day === day,
      ).length;
      penalty += classDayCount * 3;

      // Balance teacher daily load and prefer spacing out 3-JP consecutive runs in the same class
      if (chunk.teacherKey) {
        const teacherDayCount = slots.filter(
          (s) =>
            normalizeTeacherName(s.teacherName) === chunk.teacherKey && s.day === day,
        ).length;
        penalty += teacherDayCount * 2;

        const maxRun = getMaxConsecutiveRunForPlacement(
          chunk.classId,
          chunk.teacherKey,
          day,
          periods,
        );
        if (maxRun === MAX_TEACHER_CONSECUTIVE_IN_CLASS) {
          penalty += 25;
        }
      }

      // Slight preference to avoid empty gaps in the middle of the day for a class
      const dayPeriods = teachingPeriodsByDay.get(day) ?? [];
      if (dayPeriods.length > 0 && periods[0] > dayPeriods[0]) {
        const prevPeriod = periods[0] - 1;
        if (dayPeriods.includes(prevPeriod) && !classOcc.has(`${chunk.classId}__${day}__${prevPeriod}`)) {
          penalty += 2;
        }
      }

      return penalty + rng() * 1.5;
    };

    const placeChunk = (chunk: PendingChunk, day: WeekdayName, periods: number[]) => {
      for (const p of periods) {
        classOcc.add(`${chunk.classId}__${day}__${p}`);
        if (chunk.teacherKey) {
          teacherOcc.add(`${chunk.teacherKey}__${day}__${p}`);
          addTeacherClassDayOcc(chunk.classId, chunk.teacherKey, day, p);
        }
        slots.push({
          id: `${chunk.classId}__${day}__${p}`,
          classId: chunk.classId,
          day,
          period: p,
          subjectId: chunk.subjectId,
          subjectKode: chunk.subjectKode,
          subjectNama: chunk.subjectNama,
          teacherName: chunk.teacherName,
          teacherNip: chunk.teacherNip,
          locked: false,
        });
      }
      placedRecords.push({ chunk, day, periods });
    };

    const removePlacedRecord = (recIdx: number) => {
      const rec = placedRecords[recIdx];
      for (const p of rec.periods) {
        classOcc.delete(`${rec.chunk.classId}__${rec.day}__${p}`);
        if (rec.chunk.teacherKey) {
          teacherOcc.delete(`${rec.chunk.teacherKey}__${rec.day}__${p}`);
          removeTeacherClassDayOcc(rec.chunk.classId, rec.chunk.teacherKey, rec.day, p);
        }
        const slotIdx = slots.findIndex(
          (s) =>
            !s.locked &&
            s.classId === rec.chunk.classId &&
            s.day === rec.day &&
            s.period === p,
        );
        if (slotIdx !== -1) slots.splice(slotIdx, 1);
      }
      placedRecords.splice(recIdx, 1);
      return rec;
    };

    const findBestCandidate = (chunk: PendingChunk) => {
      let best: { day: WeekdayName; periods: number[]; penalty: number } | null = null;
      for (const day of activeDays) {
        const periods = teachingPeriodsByDay.get(day) ?? [];
        if (periods.length < chunk.length) continue;
        for (let i = 0; i <= periods.length - chunk.length; i++) {
          const window = periods.slice(i, i + chunk.length);
          // Require truly consecutive period numbers
          let consecutive = true;
          for (let j = 1; j < window.length; j++) {
            if (window[j] !== window[j - 1] + 1) {
              consecutive = false;
              break;
            }
          }
          if (!consecutive) continue;
          if (!canPlacePeriods(chunk.classId, chunk.teacherKey, chunk.teacherName, day, window)) {
            continue;
          }
          const pen = scoreCandidate(chunk, day, window);
          if (!best || pen < best.penalty) {
            best = { day, periods: window, penalty: pen };
          }
        }
      }
      return best;
    };

    // Order chunks hardest-first with subtle stochastic tie-breaking after attempt 0
    const ordered = [...baseChunks].sort((a, b) => {
      const diff = b.difficulty - a.difficulty;
      if (attemptIdx === 0) return diff;
      return diff + (rng() - 0.5) * 45;
    });

    const failedChunks: PendingChunk[] = [];
    let totalPenalty = 0;

    for (const chunk of ordered) {
      const candidate = findBestCandidate(chunk);
      if (candidate) {
        placeChunk(chunk, candidate.day, candidate.periods);
        totalPenalty += candidate.penalty;
        continue;
      }

      // Attempt 1-step repair: move a blocking placed record of same class OR same teacher
      let repaired = false;
      for (let rIdx = placedRecords.length - 1; rIdx >= 0; rIdx--) {
        const blocker = placedRecords[rIdx];
        if (
          blocker.chunk.classId !== chunk.classId &&
          (!chunk.teacherKey || blocker.chunk.teacherKey !== chunk.teacherKey)
        ) {
          continue;
        }
        const saved = removePlacedRecord(rIdx);
        const altForChunk = findBestCandidate(chunk);
        const altForBlocker = altForChunk
          ? (() => {
              placeChunk(chunk, altForChunk.day, altForChunk.periods);
              const bCand = findBestCandidate(saved.chunk);
              if (
                bCand &&
                (!saved.chunk.isPjok ||
                  !chunk.isPjok ||
                  bCand.periods.every((p) => p <= PJOK_PREFERRED_MAX_PERIOD)) &&
                !(
                  saved.chunk.isPjok &&
                  !chunk.isPjok &&
                  bCand.periods.some((p) => p > PJOK_PREFERRED_MAX_PERIOD)
                )
              ) {
                placeChunk(saved.chunk, bCand.day, bCand.periods);
                totalPenalty += altForChunk.penalty + bCand.penalty;
                return bCand;
              }
              // Roll back chunk placement
              removePlacedRecord(placedRecords.length - 1);
              return null;
            })()
          : null;

        if (altForBlocker) {
          repaired = true;
          break;
        } else {
          // Restore blocker
          placeChunk(saved.chunk, saved.day, saved.periods);
        }
      }

      if (!repaired) {
        failedChunks.push(chunk);
      }
    }

    // Fallback pass: if a chunk of length >= 2 still failed, split into single 1-JP slots!
    const stillUnplaced: PendingChunk[] = [];
    for (const fc of failedChunks) {
      if (fc.length <= 1) {
        stillUnplaced.push(fc);
        continue;
      }
      for (let k = 0; k < fc.length; k++) {
        const unit: PendingChunk = {
          ...fc,
          chunkId: `${fc.chunkId}__u${k}`,
          length: 1,
        };
        const cand = findBestCandidate(unit);
        if (cand) {
          placeChunk(unit, cand.day, cand.periods);
          totalPenalty += cand.penalty + 35; // penalty for splitting block
        } else {
          // Try 1-step repair for single unit
          let unitRepaired = false;
          for (let rIdx = placedRecords.length - 1; rIdx >= 0; rIdx--) {
            const blocker = placedRecords[rIdx];
            if (
              blocker.chunk.classId !== unit.classId &&
              (!unit.teacherKey || blocker.chunk.teacherKey !== unit.teacherKey)
            ) {
              continue;
            }
            const saved = removePlacedRecord(rIdx);
            const altU = findBestCandidate(unit);
            if (altU) {
              placeChunk(unit, altU.day, altU.periods);
              const altB = findBestCandidate(saved.chunk);
              if (altB) {
                placeChunk(saved.chunk, altB.day, altB.periods);
                totalPenalty += altU.penalty + altB.penalty + 35;
                unitRepaired = true;
                break;
              }
              removePlacedRecord(placedRecords.length - 1);
            }
            placeChunk(saved.chunk, saved.day, saved.periods);
          }
          if (!unitRepaired) {
            stillUnplaced.push(unit);
          }
        }
      }
    }

    return {
      slots,
      unplacedChunks: stillUnplaced,
      softPenalty: totalPenalty,
    };
  };

  let bestResult: AttemptResult = runAttempt(0);
  let attemptsUsed = 1;
  const maxAttempts = baseChunks.length === 0 ? 1 : 24;

  for (let i = 1; i < maxAttempts; i++) {
    // Even if unplaced == 0, do a couple quick tries if softPenalty is high to get nicer distribution
    if (bestResult.unplacedChunks.length === 0 && i >= 6) break;
    attemptsUsed += 1;
    const candidate = runAttempt(i);
    if (
      candidate.unplacedChunks.length < bestResult.unplacedChunks.length ||
      (candidate.unplacedChunks.length === bestResult.unplacedChunks.length &&
        candidate.softPenalty < bestResult.softPenalty)
    ) {
      bestResult = candidate;
    }
  }

  // Group unplaced chunks by class+subject for clear reporting
  const unplacedMap = new Map<string, UnplacedBlockReport>();
  for (const uc of bestResult.unplacedChunks) {
    const k = `${uc.classId}__${uc.subjectId}`;
    const clsName = classMap.get(uc.classId)?.nama ?? uc.classId;
    const classDemand = classTotalDemand.get(uc.classId) ?? 0;
    const teacherDemand = uc.teacherKey ? teacherTotalDemand.get(uc.teacherKey) ?? 0 : 0;

    let reason = `Slot guru & kelas pada jam aktif tidak memiliki irisan kosong yang cocok (maks. ${MAX_TEACHER_CONSECUTIVE_IN_CLASS} JP berurutan per guru dalam satu kelas).`;
    if (classDemand > totalWeeklySlotsPerClass) {
      reason = `Total beban kelas ${clsName} (${classDemand} JP) melebihi kapasitas minggu aktif (${totalWeeklySlotsPerClass} JP).`;
    } else if (teacherDemand > totalWeeklySlotsPerClass) {
      reason = `Total beban mengajar ${uc.teacherName} (${teacherDemand} JP) melebihi kapasitas jam minggu aktif (${totalWeeklySlotsPerClass} JP).`;
    }

    const existing = unplacedMap.get(k);
    if (existing) {
      existing.missingJp += uc.length;
    } else {
      unplacedMap.set(k, {
        classId: uc.classId,
        classNama: clsName,
        subjectId: uc.subjectId,
        subjectNama: uc.subjectNama,
        teacherName: uc.teacherName,
        missingJp: uc.length,
        reason,
      });
    }
  }

  const classRankMap = new Map(
    sortClasses(db.classes).map((c, idx) => [c.id, idx]),
  );
  const dayRank = new Map(ALL_WEEKDAYS.map((d, i) => [d, i]));
  const sortedSlots = [...bestResult.slots].sort((a, b) => {
    if (a.classId !== b.classId) {
      const ra = classRankMap.get(a.classId) ?? Number.MAX_SAFE_INTEGER;
      const rb = classRankMap.get(b.classId) ?? Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return compareClassNames(a.classId, b.classId);
    }
    const dr = (dayRank.get(a.day) ?? 9) - (dayRank.get(b.day) ?? 9);
    if (dr !== 0) return dr;
    return a.period - b.period;
  });

  const finishedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    slots: sortedSlots,
    unplaced: Array.from(unplacedMap.values()),
    attemptsUsed,
    durationMs: Math.max(1, Math.round(finishedAt - startedAt)),
  };
}

export function sortClassesNatural(classes: Classroom[]): Classroom[] {
  return sortClasses(classes);
}
