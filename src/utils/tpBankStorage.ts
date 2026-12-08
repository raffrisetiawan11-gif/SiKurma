import type {
  BankTpActivityVariation,
  BankTpItem,
  SubjectCurriculum,
  TeachingModule,
} from '../types/curriculum.ts';

const BANK_TP_STORAGE_KEY = 'sikurma_bank_tp_fase_d_v1';

export function normalizeTingkatDigit(raw?: string): '7' | '8' | '9' {
  const clean = String(raw ?? '').trim().toUpperCase();
  if (clean.includes('9') || clean.includes('IX')) return '9';
  if (clean.includes('8') || clean.includes('VIII')) return '8';
  return '7';
}

export function formatKegiatanDraft(v: BankTpActivityVariation): string {
  const parts: string[] = [];
  if (v.pendahuluan?.trim()) {
    parts.push(`1. Pendahuluan:\n${v.pendahuluan.trim()}`);
  }
  if (v.inti?.trim()) {
    parts.push(`2. Kegiatan Inti:\n${v.inti.trim()}`);
  }
  if (v.penutup?.trim()) {
    parts.push(`3. Penutup:\n${v.penutup.trim()}`);
  }
  return parts.join('\n\n').slice(0, 1950);
}

export function loadBankTpFromStorage(): BankTpItem[] {
  try {
    const raw = localStorage.getItem(BANK_TP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BankTpItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.tp === 'string' &&
        typeof item.materi === 'string',
    );
  } catch {
    return [];
  }
}

export function saveBankTpToStorage(items: BankTpItem[]): void {
  try {
    localStorage.setItem(BANK_TP_STORAGE_KEY, JSON.stringify(items.slice(0, 300)));
  } catch {
    // Ignore localStorage quota error
  }
}

export function saveGeneratedTpItemsToBank(params: {
  tingkat: '7' | '8' | '9';
  subjectId: string;
  subjectNama: string;
  semester: 'Ganjil' | 'Genap';
  items: Array<{
    tp: string;
    materi: string;
    kegiatanVariasi: BankTpActivityVariation[];
  }>;
}): BankTpItem[] {
  const existing = loadBankTpFromStorage();
  const now = new Date().toISOString();

  const keyFor = (it: { tingkat: string; subjectId: string; tp: string }) =>
    `${it.tingkat}__${it.subjectId}__${it.tp.trim().toLowerCase()}`;

  const map = new Map<string, BankTpItem>();
  for (const item of existing) {
    map.set(keyFor(item), item);
  }

  for (const gen of params.items) {
    const cleanTp = gen.tp.trim();
    const cleanMateri = gen.materi.trim();
    if (!cleanTp || !cleanMateri) continue;

    const k = keyFor({
      tingkat: params.tingkat,
      subjectId: params.subjectId,
      tp: cleanTp,
    });
    const prev = map.get(k);
    map.set(k, {
      id: prev?.id ?? `tp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      tingkat: params.tingkat,
      subjectId: params.subjectId,
      subjectNama: params.subjectNama,
      semester: params.semester,
      tp: cleanTp,
      materi: cleanMateri,
      kegiatanVariasi:
        gen.kegiatanVariasi.length > 0
          ? gen.kegiatanVariasi
          : prev?.kegiatanVariasi ?? [],
      source: 'ai',
      createdAt: prev?.createdAt ?? now,
    });
  }

  const next = Array.from(map.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  saveBankTpToStorage(next);
  return next;
}

export function upsertModulAjarToTpBank(modul: {
  tingkat: '7' | '8' | '9';
  subjectId: string;
  subjectNama: string;
  semester: 'Ganjil' | 'Genap';
  topikMateri: string;
  tujuanPembelajaran: string;
  kegiatanPendahuluan: string;
  kegiatanInti: string;
  kegiatanPenutup: string;
  modelPembelajaran: string;
}): BankTpItem[] {
  const cleanTp = modul.tujuanPembelajaran.trim().slice(0, 380);
  const cleanMateri = modul.topikMateri.trim().slice(0, 220);
  if (!cleanTp || !cleanMateri) return loadBankTpFromStorage();

  const existing = loadBankTpFromStorage();
  const key = `${modul.tingkat}__${modul.subjectId}__${cleanTp.toLowerCase()}`;
  const filtered = existing.filter(
    (item) =>
      `${item.tingkat}__${item.subjectId}__${item.tp.trim().toLowerCase()}` !== key,
  );

  const newEntry: BankTpItem = {
    id: `tp-mod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    tingkat: modul.tingkat,
    subjectId: modul.subjectId,
    subjectNama: modul.subjectNama,
    semester: modul.semester,
    tp: cleanTp,
    materi: cleanMateri,
    kegiatanVariasi: [
      {
        label: `Modul Ajar (${modul.modelPembelajaran})`,
        pendahuluan: modul.kegiatanPendahuluan.trim().slice(0, 600),
        inti: modul.kegiatanInti.trim().slice(0, 900),
        penutup: modul.kegiatanPenutup.trim().slice(0, 500),
      },
    ],
    source: 'modul_ajar',
    createdAt: new Date().toISOString(),
  };

  const next = [newEntry, ...filtered];
  saveBankTpToStorage(next);
  return next;
}

export function removeBankTpItemFromStorage(id: string): BankTpItem[] {
  const next = loadBankTpFromStorage().filter((item) => item.id !== id);
  saveBankTpToStorage(next);
  return next;
}

export function getMergedTpBankOptions(params: {
  localItems: BankTpItem[];
  teachingModules?: TeachingModule[];
  subjectCurriculums?: Record<string, SubjectCurriculum>;
  subjectNameById?: Record<string, string>;
  subjectId?: string;
  tingkat?: '7' | '8' | '9';
  semester?: 'Ganjil' | 'Genap';
}): BankTpItem[] {
  const {
    localItems,
    teachingModules = [],
    subjectCurriculums = {},
    subjectNameById = {},
    subjectId,
    tingkat,
    semester,
  } = params;
  const map = new Map<string, BankTpItem>();

  const makeKey = (it: { tingkat: string; subjectId: string; tp: string }) =>
    `${it.tingkat}__${it.subjectId}__${it.tp.trim().toLowerCase()}`;

  // 1. Seed from Cloud Master CP/TP database
  for (const [sid, curriculum] of Object.entries(subjectCurriculums)) {
    if (subjectId && sid !== subjectId) continue;
    const subName = subjectNameById[sid] || sid;
    for (const entry of curriculum.tps ?? []) {
      if (tingkat && entry.tingkat !== tingkat) continue;
      if (semester && entry.semester !== semester) continue;
      const cleanTp = entry.tp.trim().slice(0, 380);
      const cleanMateri = entry.materi.trim().slice(0, 220);
      if (!cleanTp || !cleanMateri) continue;

      const item: BankTpItem = {
        id: `cloud-${sid}-${entry.id}`,
        tingkat: entry.tingkat,
        subjectId: sid,
        subjectNama: subName,
        semester: entry.semester,
        kodeTp: entry.kodeTp,
        tp: cleanTp,
        materi: cleanMateri,
        kegiatanVariasi: [],
        source: entry.source,
        fromCloud: true,
        createdAt: curriculum.updatedAt || new Date().toISOString(),
      };
      map.set(makeKey(item), item);
    }
  }

  // 2. Merge saved Teaching Modules (adds ready-to-use Pendahuluan/Inti/Penutup activity variations)
  for (const mod of teachingModules) {
    if (subjectId && mod.subjectId !== subjectId) continue;
    if (tingkat && mod.tingkat !== tingkat) continue;
    if (semester && mod.semester !== semester) continue;
    const cleanTp = mod.tujuanPembelajaran.trim().slice(0, 380);
    const cleanMateri = mod.topikMateri.trim().slice(0, 220);
    if (!cleanTp || !cleanMateri) continue;

    const modVariation: BankTpActivityVariation = {
      label: `Modul Ajar (${mod.modelPembelajaran})`,
      pendahuluan: mod.kegiatanPendahuluan.trim().slice(0, 600),
      inti: mod.kegiatanInti.trim().slice(0, 900),
      penutup: mod.kegiatanPenutup.trim().slice(0, 500),
    };

    const k = makeKey({ tingkat: mod.tingkat, subjectId: mod.subjectId, tp: cleanTp });
    const existing = map.get(k);
    if (existing) {
      map.set(k, {
        ...existing,
        source: 'modul_ajar',
        kegiatanVariasi: [modVariation, ...existing.kegiatanVariasi],
      });
    } else {
      map.set(k, {
        id: `mod-${mod.id}`,
        tingkat: mod.tingkat,
        subjectId: mod.subjectId,
        subjectNama: mod.subjectNama,
        semester: mod.semester,
        tp: cleanTp,
        materi: cleanMateri,
        kegiatanVariasi: [modVariation],
        source: 'modul_ajar',
        fromCloud: true,
        createdAt: mod.updatedAt || mod.createdAt || new Date().toISOString(),
      });
    }
  }

  // 3. Merge LocalStorage Bank TP items (and preserve activity variations when TP matches Cloud/Modul)
  for (const item of localItems) {
    if (subjectId && item.subjectId !== subjectId) continue;
    if (tingkat && item.tingkat !== tingkat) continue;
    if (semester && item.semester !== semester) continue;
    const k = makeKey(item);
    const existing = map.get(k);
    if (!existing) {
      map.set(k, item);
    } else if (item.kegiatanVariasi.length > 0) {
      map.set(k, {
        ...existing,
        kegiatanVariasi: [
          ...existing.kegiatanVariasi,
          ...item.kegiatanVariasi.filter(
            (v) =>
              !existing.kegiatanVariasi.some(
                (ev) => ev.label.toLowerCase() === v.label.toLowerCase(),
              ),
          ),
        ],
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.fromCloud && !b.fromCloud) return -1;
    if (b.fromCloud && !a.fromCloud) return 1;
    if (a.kodeTp && b.kodeTp) {
      return a.kodeTp.localeCompare(b.kodeTp, 'id', { numeric: true });
    }
    if (a.source === 'modul_ajar' && b.source !== 'modul_ajar') return -1;
    if (b.source === 'modul_ajar' && a.source !== 'modul_ajar') return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}
