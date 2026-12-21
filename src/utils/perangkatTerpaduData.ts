import type {
  AtpDistribusiItem,
  CpAtpKktpPlan,
  CpElemenItem,
  KktpIntervalBand,
  KktpMethodType,
  ProtaAtpItem,
  ProtaPromesPlan,
  SchoolConfig,
  SemesterWeekConfig,
  Subject,
  TeacherCoverConfig,
  TimetableSubjectLoad,
} from '../types/curriculum.ts';
import {
  buildDefaultCoverConfig,
  buildDefaultCpElemen,
  buildDefaultKktpIntervals,
  sanitizeAtpDistribusiItems,
  sanitizeCpElemenList,
  sanitizeKktpIntervals,
  sanitizeKktpMethod,
  sanitizeTeacherCoverConfig,
} from './cpAtpKktpData.ts';
import {
  autoDistributePromesWeeks,
  buildDefaultAtpFromKurikulum,
  computeSemesterWeekStats,
  createDefaultSemesterWeekConfig,
  getSubjectCpSpec,
  inferSubjectDefaultJp,
  sanitizeProtaAtpItems,
  sanitizeSemesterWeekConfig,
} from './protaPromesData.ts';

/**
 * Single source of truth for every TP/ATP row across:
 * CP & ATP (+JP) -> Pekan Efektif -> Prota -> Promes -> KKTP
 */
export interface UnifiedTpItem {
  id: string;
  semester: 'Ganjil' | 'Genap';
  kodeTp: string;
  elemenCp: string;
  materiPokok: string;
  tujuanPembelajaran: string;
  alokasiJp: number;
  profilLulusan: string;
  weekAllocations: Record<string, number>;
  kktpIndikator: string;
  rubrikPerluBimbingan: string;
  rubrikCukup: string;
  rubrikBaik: string;
  rubrikSangatBaik: string;
}

export interface UnifiedPerangkatDraft {
  /** Existing Firestore IDs (if loaded/synced from cloud) */
  protaPlanId?: string;
  cpPlanId?: string;
  subjectId: string;
  subjectNama: string;
  tingkat: '7' | '8' | '9';
  fase: string;
  tahunAjaran: string;
  referensiRegulasi: string;
  guruNama: string;
  guruNip: string;
  /** Shared CP Elements */
  cpElemen: CpElemenItem[];
  /** Shared Effective Weeks Configuration */
  ganjilConfig: SemesterWeekConfig;
  genapConfig: SemesterWeekConfig;
  /** SINGLE SOURCE OF TRUTH array synchronized across ATP, Prota, Promes & KKTP */
  items: UnifiedTpItem[];
  /** Shared KKTP Settings */
  kktpThreshold: number;
  kktpMethod: KktpMethodType;
  kktpIntervals: KktpIntervalBand[];
  /** Shared Cover Configuration */
  cover: TeacherCoverConfig;
}

export function buildCpSummaryFromElemen(
  referensiRegulasi: string,
  cpElemen: CpElemenItem[],
): string {
  const lines = cpElemen
    .filter((e) => e.nama.trim() || e.deskripsi.trim())
    .map((el) => `[${el.nama.trim() || 'Elemen'}] ${el.deskripsi.trim()}`);
  const header = referensiRegulasi.trim();
  return header ? `${header}\n${lines.join('\n')}` : lines.join('\n');
}

function defaultKktpCopy(shortTopic: string) {
  const topic = shortTopic || 'materi pembelajaran';
  return {
    kktpIndikator: `Peserta didik mampu menguasai, menjelaskan konsep inti, dan menyelesaikan latihan/praktik pada materi ${topic} minimal memenuhi kategori Baik.`,
    rubrikPerluBimbingan: `Belum mampu mengidentifikasi konsep dasar ${topic} secara mandiri dan masih memerlukan bimbingan penuh.`,
    rubrikCukup: `Mampu menyebutkan konsep dasar ${topic}, namun masih terdapat kekeliruan saat menerapkan dalam latihan.`,
    rubrikBaik: `Mampu menjelaskan konsep dan menerapkan materi ${topic} secara tepat pada sebagian besar konteks soal/praktik.`,
    rubrikSangatBaik: `Mampu menganalisis, menerapkan, serta mengomunikasikan materi ${topic} secara runtut, kritis, dan mandiri.`,
  };
}

function normalizeMatchKey(val: string): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function parseCpSummaryToElemen(summary: string, fallbackNama: string): CpElemenItem[] {
  const clean = String(summary ?? '').trim();
  if (!clean) return buildDefaultCpElemen(fallbackNama);

  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: CpElemenItem[] = [];
  for (const line of lines) {
    const match = line.match(/^\[([^\]]+)\]\s*(.+)$/);
    if (match) {
      parsed.push({
        id: `cp_el_${parsed.length + 1}`,
        nama: match[1].trim().slice(0, 140),
        deskripsi: match[2].trim().slice(0, 3000),
      });
    }
  }
  return parsed.length > 0 ? parsed : buildDefaultCpElemen(fallbackNama);
}

/**
 * Re-distribute JP across items in one semester so the total matches target usable JP.
 */
export function balanceSemesterItemsJpToTarget(
  items: UnifiedTpItem[],
  semester: 'Ganjil' | 'Genap',
  targetJp: number,
): UnifiedTpItem[] {
  const indices = items
    .map((item, idx) => (item.semester === semester ? idx : -1))
    .filter((idx) => idx >= 0);
  if (indices.length === 0) return items;

  const safeTarget = Math.max(indices.length, Math.round(Number(targetJp) || indices.length));
  const currentTotal = indices.reduce(
    (acc, idx) => acc + Math.max(1, Math.round(Number(items[idx].alokasiJp) || 1)),
    0,
  );

  // Proportional scaling with floor = 1, then distribute remainder
  const scaled = indices.map((idx) => {
    const cur = Math.max(1, Math.round(Number(items[idx].alokasiJp) || 1));
    const exact = (cur / Math.max(1, currentTotal)) * safeTarget;
    return {
      idx,
      floorVal: Math.max(1, Math.floor(exact)),
      frac: exact - Math.floor(exact),
    };
  });

  let sum = scaled.reduce((acc, s) => acc + s.floorVal, 0);
  if (sum < safeTarget) {
    const order = [...scaled].sort((a, b) => b.frac - a.frac);
    let cursor = 0;
    while (sum < safeTarget) {
      order[cursor % order.length].floorVal += 1;
      sum += 1;
      cursor += 1;
    }
  } else if (sum > safeTarget) {
    const order = [...scaled].sort((a, b) => a.frac - b.frac);
    let guard = 0;
    while (sum > safeTarget && guard < 2000) {
      let reduced = false;
      for (const s of order) {
        if (sum <= safeTarget) break;
        if (s.floorVal > 1) {
          s.floorVal -= 1;
          sum -= 1;
          reduced = true;
        }
      }
      if (!reduced) break;
      guard += 1;
    }
  }

  const nextMap = new Map(scaled.map((s) => [s.idx, s.floorVal]));
  return items.map((item, idx) =>
    nextMap.has(idx) ? { ...item, alokasiJp: nextMap.get(idx)! } : item,
  );
}

export function autoDistributeUnifiedPromesWeeks(
  items: UnifiedTpItem[],
  config: SemesterWeekConfig,
  semester: 'Ganjil' | 'Genap',
): UnifiedTpItem[] {
  const protaView: ProtaAtpItem[] = items.map((it) => ({
    id: it.id,
    semester: it.semester,
    kodeTp: it.kodeTp,
    elemenCp: it.elemenCp,
    tujuanPembelajaran: it.tujuanPembelajaran,
    materiPokok: it.materiPokok,
    alokasiJp: it.alokasiJp,
    profilLulusan: it.profilLulusan,
    weekAllocations: it.weekAllocations,
  }));
  const distributed = autoDistributePromesWeeks(protaView, config, semester);
  const allocById = new Map(distributed.map((d) => [d.id, d.weekAllocations]));
  return items.map((it) => ({
    ...it,
    weekAllocations: allocById.get(it.id) ?? it.weekAllocations,
  }));
}

export function buildFreshUnifiedDraft(params: {
  subject: Subject;
  tingkat: '7' | '8' | '9';
  config: SchoolConfig;
  guruNama: string;
  guruNip: string;
  timetableLoads?: TimetableSubjectLoad[];
}): UnifiedPerangkatDraft {
  const { subject, tingkat, config, guruNama, guruNip, timetableLoads } = params;
  const spec = getSubjectCpSpec(subject.nama);
  const jpPerMinggu = inferSubjectDefaultJp(subject, timetableLoads);
  const ganjilConfig = createDefaultSemesterWeekConfig('Ganjil', jpPerMinggu);
  const genapConfig = createDefaultSemesterWeekConfig('Genap', jpPerMinggu);
  const kktpThreshold = Math.max(40, Math.min(95, Math.round(Number(subject.kktp) || 75)));

  const baseItems = buildDefaultAtpFromKurikulum({
    subjectNama: subject.nama,
    tingkat,
    ganjilConfig,
    genapConfig,
  });

  const unifiedItems: UnifiedTpItem[] = baseItems.map((it) => {
    const kktpDefaults = defaultKktpCopy(it.materiPokok || it.kodeTp);
    return {
      ...it,
      ...kktpDefaults,
    };
  });

  return {
    subjectId: subject.id,
    subjectNama: subject.nama,
    tingkat,
    fase: config.faseDefault || 'Fase D',
    tahunAjaran: config.tahunAjaran || '2026/2027',
    referensiRegulasi: spec.referensiRegulasi,
    guruNama,
    guruNip,
    cpElemen: buildDefaultCpElemen(subject.nama),
    ganjilConfig,
    genapConfig,
    items: unifiedItems,
    kktpThreshold,
    kktpMethod: 'interval_nilai',
    kktpIntervals: buildDefaultKktpIntervals(kktpThreshold),
    cover: buildDefaultCoverConfig({ subject, tingkat, config }),
  };
}

/**
 * Merges an existing ProtaPromesPlan and/or CpAtpKktpPlan into one unified synchronized draft.
 * Preserves weekAllocations from Prota/Promes and KKTP rubrics/Cover/CP elements from CP/ATP/KKTP.
 */
export function buildUnifiedDraftFromSources(params: {
  subject: Subject;
  tingkat: '7' | '8' | '9';
  config: SchoolConfig;
  guruNama: string;
  guruNip: string;
  protaPlan?: ProtaPromesPlan | null;
  cpPlan?: CpAtpKktpPlan | null;
  timetableLoads?: TimetableSubjectLoad[];
}): UnifiedPerangkatDraft {
  const { subject, tingkat, config, guruNama, guruNip, protaPlan, cpPlan, timetableLoads } = params;

  if (!protaPlan && !cpPlan) {
    return buildFreshUnifiedDraft({ subject, tingkat, config, guruNama, guruNip, timetableLoads });
  }

  const spec = getSubjectCpSpec(subject.nama);
  const defaultJp = inferSubjectDefaultJp(subject, timetableLoads);
  const ganjilConfig = protaPlan
    ? sanitizeSemesterWeekConfig(protaPlan.ganjilConfig, 'Ganjil')
    : createDefaultSemesterWeekConfig('Ganjil', defaultJp);
  const genapConfig = protaPlan
    ? sanitizeSemesterWeekConfig(protaPlan.genapConfig, 'Genap')
    : createDefaultSemesterWeekConfig('Genap', defaultJp);

  const protaItems = protaPlan ? sanitizeProtaAtpItems(protaPlan.items) : [];
  const cpAtpItems = cpPlan ? sanitizeAtpDistribusiItems(cpPlan.atpItems) : [];

  // Build quick lookup maps for matching CP/ATP rows with Prota/Promes rows
  const protaById = new Map(protaItems.map((it) => [it.id, it]));
  const protaByCode = new Map(
    protaItems.map((it) => [`${it.semester}__${normalizeMatchKey(it.kodeTp)}`, it]),
  );
  const cpById = new Map(cpAtpItems.map((it) => [it.id, it]));
  const cpByCode = new Map(
    cpAtpItems.map((it) => [`${it.semester}__${normalizeMatchKey(it.kodeTp)}`, it]),
  );

  // Pick the most recently updated source as primary ordering when both exist
  const preferCpOrder =
    cpPlan != null &&
    (!protaPlan || (cpPlan.updatedAt || '') >= (protaPlan.updatedAt || ''));

  let mergedItems: UnifiedTpItem[] = [];

  if (cpAtpItems.length > 0 && preferCpOrder) {
    const usedProtaIds = new Set<string>();
    mergedItems = cpAtpItems.map((cpIt) => {
      const matched =
        protaById.get(cpIt.id) ||
        protaByCode.get(`${cpIt.semester}__${normalizeMatchKey(cpIt.kodeTp)}`);
      if (matched) usedProtaIds.add(matched.id);
      const fallbackKktp = defaultKktpCopy(cpIt.materiPokok || cpIt.kodeTp);
      return {
        id: cpIt.id,
        semester: cpIt.semester,
        kodeTp: cpIt.kodeTp,
        elemenCp: cpIt.elemenCp,
        materiPokok: cpIt.materiPokok,
        tujuanPembelajaran: cpIt.tujuanPembelajaran,
        alokasiJp: cpIt.alokasiJp,
        profilLulusan: cpIt.profilLulusan || matched?.profilLulusan || spec.defaultDpl,
        weekAllocations: matched ? { ...matched.weekAllocations } : {},
        kktpIndikator: cpIt.kktpIndikator || fallbackKktp.kktpIndikator,
        rubrikPerluBimbingan: cpIt.rubrikPerluBimbingan || fallbackKktp.rubrikPerluBimbingan,
        rubrikCukup: cpIt.rubrikCukup || fallbackKktp.rubrikCukup,
        rubrikBaik: cpIt.rubrikBaik || fallbackKktp.rubrikBaik,
        rubrikSangatBaik: cpIt.rubrikSangatBaik || fallbackKktp.rubrikSangatBaik,
      };
    });
    // Include any extra rows that only lived in ProtaPromes
    for (const pIt of protaItems) {
      if (usedProtaIds.has(pIt.id)) continue;
      const fallbackKktp = defaultKktpCopy(pIt.materiPokok || pIt.kodeTp);
      mergedItems.push({
        id: pIt.id,
        semester: pIt.semester,
        kodeTp: pIt.kodeTp,
        elemenCp: pIt.elemenCp,
        materiPokok: pIt.materiPokok,
        tujuanPembelajaran: pIt.tujuanPembelajaran,
        alokasiJp: pIt.alokasiJp,
        profilLulusan: pIt.profilLulusan || spec.defaultDpl,
        weekAllocations: { ...pIt.weekAllocations },
        ...fallbackKktp,
      });
    }
  } else if (protaItems.length > 0) {
    const usedCpIds = new Set<string>();
    mergedItems = protaItems.map((pIt) => {
      const matched =
        cpById.get(pIt.id) ||
        cpByCode.get(`${pIt.semester}__${normalizeMatchKey(pIt.kodeTp)}`);
      if (matched) usedCpIds.add(matched.id);
      const fallbackKktp = defaultKktpCopy(pIt.materiPokok || pIt.kodeTp);
      return {
        id: pIt.id,
        semester: pIt.semester,
        kodeTp: pIt.kodeTp,
        elemenCp: pIt.elemenCp || matched?.elemenCp || '',
        materiPokok: pIt.materiPokok || matched?.materiPokok || '',
        tujuanPembelajaran: pIt.tujuanPembelajaran || matched?.tujuanPembelajaran || '',
        alokasiJp: pIt.alokasiJp,
        profilLulusan: pIt.profilLulusan || matched?.profilLulusan || spec.defaultDpl,
        weekAllocations: { ...pIt.weekAllocations },
        kktpIndikator: matched?.kktpIndikator || fallbackKktp.kktpIndikator,
        rubrikPerluBimbingan: matched?.rubrikPerluBimbingan || fallbackKktp.rubrikPerluBimbingan,
        rubrikCukup: matched?.rubrikCukup || fallbackKktp.rubrikCukup,
        rubrikBaik: matched?.rubrikBaik || fallbackKktp.rubrikBaik,
        rubrikSangatBaik: matched?.rubrikSangatBaik || fallbackKktp.rubrikSangatBaik,
      };
    });
    for (const cIt of cpAtpItems) {
      if (usedCpIds.has(cIt.id)) continue;
      const fallbackKktp = defaultKktpCopy(cIt.materiPokok || cIt.kodeTp);
      mergedItems.push({
        id: cIt.id,
        semester: cIt.semester,
        kodeTp: cIt.kodeTp,
        elemenCp: cIt.elemenCp,
        materiPokok: cIt.materiPokok,
        tujuanPembelajaran: cIt.tujuanPembelajaran,
        alokasiJp: cIt.alokasiJp,
        profilLulusan: cIt.profilLulusan || spec.defaultDpl,
        weekAllocations: {},
        kktpIndikator: cIt.kktpIndikator || fallbackKktp.kktpIndikator,
        rubrikPerluBimbingan: cIt.rubrikPerluBimbingan || fallbackKktp.rubrikPerluBimbingan,
        rubrikCukup: cIt.rubrikCukup || fallbackKktp.rubrikCukup,
        rubrikBaik: cIt.rubrikBaik || fallbackKktp.rubrikBaik,
        rubrikSangatBaik: cIt.rubrikSangatBaik || fallbackKktp.rubrikSangatBaik,
      });
    }
  } else {
    const fresh = buildFreshUnifiedDraft({ subject, tingkat, config, guruNama, guruNip, timetableLoads });
    mergedItems = fresh.items;
  }

  // If a CP plan was loaded without any Promes week allocations yet, auto-populate Promes weeks cleanly
  const hasAnyGanjilWeek = mergedItems.some(
    (it) => it.semester === 'Ganjil' && Object.keys(it.weekAllocations).length > 0,
  );
  const hasAnyGenapWeek = mergedItems.some(
    (it) => it.semester === 'Genap' && Object.keys(it.weekAllocations).length > 0,
  );
  if (!hasAnyGanjilWeek) {
    mergedItems = autoDistributeUnifiedPromesWeeks(mergedItems, ganjilConfig, 'Ganjil');
  }
  if (!hasAnyGenapWeek) {
    mergedItems = autoDistributeUnifiedPromesWeeks(mergedItems, genapConfig, 'Genap');
  }

  const kktpThreshold = cpPlan
    ? Math.max(40, Math.min(95, Math.round(Number(cpPlan.kktpThreshold) || subject.kktp || 75)))
    : Math.max(40, Math.min(95, Math.round(Number(subject.kktp) || 75)));

  const cpElemen = cpPlan
    ? sanitizeCpElemenList(cpPlan.cpElemen)
    : parseCpSummaryToElemen(protaPlan?.cpSummary ?? '', subject.nama);

  const defaultCover = buildDefaultCoverConfig({ subject, tingkat, config });
  const cover = cpPlan
    ? sanitizeTeacherCoverConfig(cpPlan.cover, defaultCover)
    : {
        ...defaultCover,
        subJudul:
          'Capaian Pembelajaran (CP), ATP (+JP), Pekan Efektif, Prota, Promes & KKTP',
      };

  const resolvedGuruNama =
    (preferCpOrder ? cpPlan?.guruNama : protaPlan?.guruNama) ||
    cpPlan?.guruNama ||
    protaPlan?.guruNama ||
    guruNama;
  const resolvedGuruNip =
    (preferCpOrder ? cpPlan?.guruNip : protaPlan?.guruNip) ||
    cpPlan?.guruNip ||
    protaPlan?.guruNip ||
    guruNip;

  return {
    protaPlanId: protaPlan?.id,
    cpPlanId: cpPlan?.id,
    subjectId: subject.id,
    subjectNama: subject.nama,
    tingkat,
    fase: cpPlan?.fase || protaPlan?.fase || config.faseDefault || 'Fase D',
    tahunAjaran: cpPlan?.tahunAjaran || protaPlan?.tahunAjaran || config.tahunAjaran || '2026/2027',
    referensiRegulasi: cpPlan?.referensiRegulasi || spec.referensiRegulasi,
    guruNama: resolvedGuruNama,
    guruNip: resolvedGuruNip,
    cpElemen: cpElemen.length > 0 ? cpElemen : buildDefaultCpElemen(subject.nama),
    ganjilConfig,
    genapConfig,
    items: mergedItems,
    kktpThreshold,
    kktpMethod: cpPlan ? sanitizeKktpMethod(cpPlan.kktpMethod) : 'interval_nilai',
    kktpIntervals: cpPlan
      ? sanitizeKktpIntervals(cpPlan.kktpIntervals, kktpThreshold)
      : buildDefaultKktpIntervals(kktpThreshold),
    cover,
  };
}

/**
 * Splits the single synchronized UnifiedPerangkatDraft into payloads for both existing
 * Firestore collections (`protaPromesPlans` and `cpAtpKktpPlans`) so cloud saves stay
 * 100% synced while maintaining full backward compatibility with deployed security rules.
 */
export function splitUnifiedDraftToSavePayloads(draft: UnifiedPerangkatDraft): {
  protaPayload: Omit<ProtaPromesPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'> & { id?: string };
  cpAtpKktpPayload: Omit<CpAtpKktpPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'> & { id?: string };
} {
  const protaItems: ProtaAtpItem[] = draft.items.map((it) => ({
    id: it.id,
    semester: it.semester,
    kodeTp: it.kodeTp.trim() || 'TP',
    elemenCp: it.elemenCp.trim(),
    tujuanPembelajaran: it.tujuanPembelajaran.trim(),
    materiPokok: it.materiPokok.trim(),
    alokasiJp: Math.max(1, Math.min(60, Math.round(Number(it.alokasiJp) || 2))),
    profilLulusan: it.profilLulusan.trim(),
    weekAllocations: { ...it.weekAllocations },
  }));

  const atpItems: AtpDistribusiItem[] = draft.items.map((it) => ({
    id: it.id,
    elemenCp: it.elemenCp.trim(),
    semester: it.semester,
    kodeTp: it.kodeTp.trim() || 'TP',
    tujuanPembelajaran: it.tujuanPembelajaran.trim(),
    materiPokok: it.materiPokok.trim(),
    alokasiJp: Math.max(1, Math.min(60, Math.round(Number(it.alokasiJp) || 2))),
    profilLulusan: it.profilLulusan.trim(),
    kktpIndikator: it.kktpIndikator.trim(),
    rubrikPerluBimbingan: it.rubrikPerluBimbingan.trim(),
    rubrikCukup: it.rubrikCukup.trim(),
    rubrikBaik: it.rubrikBaik.trim(),
    rubrikSangatBaik: it.rubrikSangatBaik.trim(),
  }));

  const cpSummary = buildCpSummaryFromElemen(draft.referensiRegulasi, draft.cpElemen);

  return {
    protaPayload: {
      ...(draft.protaPlanId ? { id: draft.protaPlanId } : {}),
      subjectId: draft.subjectId,
      subjectNama: draft.subjectNama,
      tingkat: draft.tingkat,
      fase: draft.fase,
      tahunAjaran: draft.tahunAjaran,
      cpSummary,
      ganjilConfig: draft.ganjilConfig,
      genapConfig: draft.genapConfig,
      items: protaItems,
      guruNama: draft.guruNama,
      guruNip: draft.guruNip,
    },
    cpAtpKktpPayload: {
      ...(draft.cpPlanId ? { id: draft.cpPlanId } : {}),
      subjectId: draft.subjectId,
      subjectNama: draft.subjectNama,
      tingkat: draft.tingkat,
      fase: draft.fase,
      tahunAjaran: draft.tahunAjaran,
      referensiRegulasi: draft.referensiRegulasi,
      cpElemen: draft.cpElemen,
      atpItems,
      kktpThreshold: draft.kktpThreshold,
      kktpMethod: draft.kktpMethod,
      kktpIntervals: draft.kktpIntervals,
      cover: {
        ...draft.cover,
        fase: draft.fase,
        tahunAjaran: draft.tahunAjaran,
      },
      guruNama: draft.guruNama,
      guruNip: draft.guruNip,
    },
  };
}

export interface UnifiedArchiveEntry {
  key: string;
  subjectId: string;
  subjectNama: string;
  tingkat: '7' | '8' | '9';
  fase: string;
  tahunAjaran: string;
  guruUid: string;
  guruNama: string;
  guruNip: string;
  updatedAt: string;
  protaPlan?: ProtaPromesPlan;
  cpPlan?: CpAtpKktpPlan;
  tpCount: number;
  totalJp: number;
  effectiveWeeksTotal: number;
  kktpThreshold: number | null;
  status: 'synced' | 'prota_only' | 'cp_only';
}

/**
 * Pairs matching `protaPromesPlans` and `cpAtpKktpPlans` records into a unified archive list.
 */
export function buildUnifiedArchiveList(
  protaPlans: ProtaPromesPlan[],
  cpPlans: CpAtpKktpPlan[],
): UnifiedArchiveEntry[] {
  const map = new Map<string, UnifiedArchiveEntry>();

  const makeKey = (p: { subjectId: string; tingkat: string; tahunAjaran: string; guruUid: string }) =>
    `${p.subjectId}__${p.tingkat}__${p.tahunAjaran}__${p.guruUid}`;

  for (const pp of protaPlans) {
    const key = makeKey(pp);
    const gStats = computeSemesterWeekStats(pp.ganjilConfig);
    const nStats = computeSemesterWeekStats(pp.genapConfig);
    map.set(key, {
      key,
      subjectId: pp.subjectId,
      subjectNama: pp.subjectNama,
      tingkat: pp.tingkat,
      fase: pp.fase,
      tahunAjaran: pp.tahunAjaran,
      guruUid: pp.guruUid,
      guruNama: pp.guruNama,
      guruNip: pp.guruNip,
      updatedAt: pp.updatedAt || pp.createdAt || '',
      protaPlan: pp,
      tpCount: pp.items.length,
      totalJp: pp.items.reduce((acc, it) => acc + (Number(it.alokasiJp) || 0), 0),
      effectiveWeeksTotal: gStats.totalEffectiveWeeks + nStats.totalEffectiveWeeks,
      kktpThreshold: null,
      status: 'prota_only',
    });
  }

  for (const cp of cpPlans) {
    const key = makeKey(cp);
    const existing = map.get(key);
    const cpJp = cp.atpItems.reduce((acc, it) => acc + (Number(it.alokasiJp) || 0), 0);
    if (existing) {
      const cpIsNewer = (cp.updatedAt || '') >= (existing.updatedAt || '');
      existing.cpPlan = cp;
      existing.kktpThreshold = cp.kktpThreshold;
      existing.status = 'synced';
      if (cpIsNewer) {
        existing.updatedAt = cp.updatedAt || cp.createdAt || existing.updatedAt;
        existing.guruNama = cp.guruNama || existing.guruNama;
        existing.guruNip = cp.guruNip || existing.guruNip;
        existing.tpCount = cp.atpItems.length || existing.tpCount;
        existing.totalJp = cpJp || existing.totalJp;
      }
    } else {
      map.set(key, {
        key,
        subjectId: cp.subjectId,
        subjectNama: cp.subjectNama,
        tingkat: cp.tingkat,
        fase: cp.fase,
        tahunAjaran: cp.tahunAjaran,
        guruUid: cp.guruUid,
        guruNama: cp.guruNama,
        guruNip: cp.guruNip,
        updatedAt: cp.updatedAt || cp.createdAt || '',
        cpPlan: cp,
        tpCount: cp.atpItems.length,
        totalJp: cpJp,
        effectiveWeeksTotal: 0,
        kktpThreshold: cp.kktpThreshold,
        status: 'cp_only',
      });
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    (b.updatedAt || '').localeCompare(a.updatedAt || ''),
  );
}
