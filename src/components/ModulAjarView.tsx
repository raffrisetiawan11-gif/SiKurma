import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookMarked,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  BankTpItem,
  DatabaseState,
  LearningModelType,
  TeachingModule,
  UserAccount,
} from '../types/curriculum.ts';
import { generateFullModulAjarAi } from '../utils/aiClient.ts';
import { formatNipLabel, formatPrintDateDMY } from '../utils/calculations.ts';
import {
  exportFullModulAjarDocx,
  exportFullModulAjarPDF,
} from '../utils/fullModulAjarExport.ts';
import {
  BENTUK_SOAL_OPTIONS,
  DPL_OPTIONS,
  KELAS_SEM_OPTIONS,
  LEVEL_C_OPTIONS,
  MAPEL_OPTIONS,
  METODE_OPTIONS,
  SSK_TEMA_OPTIONS,
  TARGET_SISWA_OPTIONS,
  buildModulPromptFromHtmlSpec,
  getMateriOptionsFor,
  getTpOptionsFor,
  matchMapelOptionFromSubjectName,
  parseKelasSemKey,
  type GeneratedFullModulAjar,
  type ModulGeneratorFormInput,
} from '../utils/modulCurriculumData.ts';
import { exportModulAjarPDF, exportModulAjarWord } from '../utils/modulAjarExport.ts';
import { inferUserNip } from '../utils/teacherDirectory.ts';
import {
  getMergedTpBankOptions,
  loadBankTpFromStorage,
  removeBankTpItemFromStorage,
  upsertModulAjarToTpBank,
} from '../utils/tpBankStorage.ts';
import {
  CpTpManagerPanel,
  type SaveSubjectCurriculumPayload,
} from './CpTpManagerPanel.tsx';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { ConfirmDialog } from './UiPrimitives.tsx';

interface ModulAjarViewProps {
  db: DatabaseState;
  currentUser: UserAccount;
  selectedSubjectId: string;
  onChangeSubject: (subjectId: string) => void;
  onSaveModule: (
    payload: Omit<
      TeachingModule,
      'id' | 'guruUid' | 'createdAt' | 'updatedAt'
    > & { id?: string },
  ) => Promise<string>;
  onDeleteModule: (moduleId: string) => Promise<void>;
  onSaveSubjectCurriculum: (
    payload: SaveSubjectCurriculumPayload,
    options?: { silent?: boolean },
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type BiodataFieldKey =
  | 'sekolah'
  | 'tglBuat'
  | 'namaKepsek'
  | 'nipKepsek'
  | 'namaGuru'
  | 'nipGuru';

const BIODATA_FIELDS: BiodataFieldKey[] = [
  'sekolah',
  'tglBuat',
  'namaKepsek',
  'nipKepsek',
  'namaGuru',
  'nipGuru',
];

const LAST_BIODATA_STORAGE_KEY = 'modulAjar_lastBiodata';
const HISTORY_BIODATA_STORAGE_KEY = 'modulAjar_biodataHistory';

function readBiodataFromStorage(): Partial<Record<BiodataFieldKey, string>> {
  try {
    const raw = localStorage.getItem(LAST_BIODATA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Partial<Record<BiodataFieldKey, string>>)
      : {};
  } catch {
    return {};
  }
}

function readBiodataHistoryFromStorage(): Partial<Record<BiodataFieldKey, string[]>> {
  try {
    const raw = localStorage.getItem(HISTORY_BIODATA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Partial<Record<BiodataFieldKey, string[]>>)
      : {};
  } catch {
    return {};
  }
}

function renderTaggedText(text: string): React.ReactNode {
  const parts = String(text || '').split(
    /(\[Mindful\]|\[Meaningful\]|\[Joyful\]|\[Integrasi SSK\]|\[C[1-6]\])/gi,
  );
  return parts.map((part, idx) => {
    const lower = part.toLowerCase();
    if (lower === '[mindful]') {
      return (
        <span
          key={idx}
          className="inline-block mx-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 font-semibold text-[11px] border border-sky-200"
        >
          {part}
        </span>
      );
    }
    if (lower === '[meaningful]') {
      return (
        <span
          key={idx}
          className="inline-block mx-0.5 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 font-semibold text-[11px] border border-indigo-200"
        >
          {part}
        </span>
      );
    }
    if (lower === '[joyful]') {
      return (
        <span
          key={idx}
          className="inline-block mx-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[11px] border border-amber-200"
        >
          {part}
        </span>
      );
    }
    if (lower === '[integrasi ssk]') {
      return (
        <span
          key={idx}
          className="inline-block mx-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 font-semibold text-[11px] border border-emerald-200"
        >
          {part}
        </span>
      );
    }
    if (/^\[c[1-6]\]$/i.test(part)) {
      return (
        <span
          key={idx}
          className="inline-block mx-0.5 px-1.5 py-0.5 rounded bg-violet-100 text-violet-900 font-mono font-bold text-[11px] border border-violet-200"
        >
          {part.toUpperCase()}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function mapMetodeToLearningModelType(metode: string): LearningModelType {
  if (metode.includes('Project')) return 'Project-Based Learning (PjBL)';
  if (metode.includes('Discovery')) return 'Discovery Learning';
  if (metode.includes('Inquiry')) return 'Inquiry Learning';
  if (metode.includes('Cooperative')) return 'Cooperative Learning';
  return 'Problem-Based Learning (PBL)';
}

export function ModulAjarView({
  db,
  currentUser,
  selectedSubjectId,
  onChangeSubject,
  onSaveModule,
  onDeleteModule,
  onSaveSubjectCurriculum,
  onNotify,
}: ModulAjarViewProps) {
  const [subTab, setSubTab] = useState<'generator' | 'archive' | 'cp_tp'>('generator');

  // === Biodata Sekolah & Pengesahan (Auto-Save localStorage + Riwayat Datalist) ===
  const initialBiodata = useMemo(() => {
    const saved = readBiodataFromStorage();
    const defaultTgl = `${db.config.kota ? `${db.config.kota}, ` : ''}${formatPrintDateDMY()}`;
    return {
      sekolah: saved.sekolah ?? db.config.namaSekolah ?? '',
      tglBuat: saved.tglBuat ?? defaultTgl,
      namaKepsek: saved.namaKepsek ?? db.config.kepalaSekolah ?? '',
      nipKepsek: saved.nipKepsek ?? db.config.nipKepalaSekolah ?? '',
      namaGuru: saved.namaGuru ?? currentUser.nama ?? '',
      nipGuru: saved.nipGuru ?? inferUserNip(currentUser, db) ?? '',
    };
  }, [db, currentUser]);

  const [biodata, setBiodata] = useState<Record<BiodataFieldKey, string>>(initialBiodata);
  const [biodataHistory, setBiodataHistory] = useState<Partial<Record<BiodataFieldKey, string[]>>>(
    () => readBiodataHistoryFromStorage(),
  );
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  // === Materi Kurikulum Merdeka & Pemilihan TP ===
  const initialMapel = useMemo(() => {
    const activeSubject =
      db.subjects.find((s) => s.id === selectedSubjectId) ?? db.subjects[0];
    return activeSubject ? matchMapelOptionFromSubjectName(activeSubject.nama) : 'Bahasa Inggris';
  }, [db.subjects, selectedSubjectId]);

  const initialKelasSem = useMemo(() => {
    const sem = db.config.semester === 'Genap' ? 'Genap' : 'Ganjil';
    return `Fase D / Kelas 7 / Semester ${sem}`;
  }, [db.config.semester]);

  const [mapel, setMapel] = useState<string>(initialMapel);
  const [kelasSem, setKelasSem] = useState<string>(initialKelasSem);

  const materiOptions = useMemo(
    () => getMateriOptionsFor(mapel, kelasSem),
    [mapel, kelasSem],
  );
  const [materiSelect, setMateriSelect] = useState<string>(() => materiOptions[0] ?? 'CUSTOM');
  const [materiCustom, setMateriCustom] = useState<string>('');
  const materiCustomInputRef = useRef<HTMLInputElement | null>(null);

  const tpOptions = useMemo(
    () => getTpOptionsFor(mapel, kelasSem, materiSelect, materiCustom),
    [mapel, kelasSem, materiSelect, materiCustom],
  );

  const [checkedTpList, setCheckedTpList] = useState<string[]>(() => tpOptions.slice(0, 2));
  const [autoAiTp, setAutoAiTp] = useState<boolean>(false);
  const [tpText, setTpText] = useState<string>(() =>
    tpOptions
      .slice(0, 2)
      .map((item, idx) => `${idx + 1}. ${item}`)
      .join('\n'),
  );

  // Alokasi & Target Siswa
  const [jmlPertemuan, setJmlPertemuan] = useState<number>(2);
  const [jpPertemuan, setJpPertemuan] = useState<string>('2 x 40 menit');
  const [targetSiswa, setTargetSiswa] = useState<string>(TARGET_SISWA_OPTIONS[0].value);
  const [diferensiasi, setDiferensiasi] = useState<string>(
    '32 siswa | Diferensiasi Konten, Proses, dan Produk',
  );

  // Metode, SSK, DPL, LKPD
  const [metode, setMetode] = useState<string>(METODE_OPTIONS[0]);
  const [useSSK, setUseSSK] = useState<boolean>(false);
  const [sskTema, setSskTema] = useState<string>(SSK_TEMA_OPTIONS[0].value);
  const [dplList, setDplList] = useState<string[]>([
    'Penalaran Kritis',
    'Kolaborasi',
    'Komunikasi',
  ]);
  const [bentukSoal, setBentukSoal] = useState<string>(BENTUK_SOAL_OPTIONS[0].value);
  const [jmlSoal, setJmlSoal] = useState<number>(6);
  const [levelC, setLevelC] = useState<string>(LEVEL_C_OPTIONS[0].value);

  // Output State (Gemini API)
  const [generating, setGenerating] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [generatedModul, setGeneratedModul] = useState<GeneratedFullModulAjar | null>(null);
  const [showPromptDrawer, setShowPromptDrawer] = useState<boolean>(false);
  const [showKunciJawaban, setShowKunciJawaban] = useState<boolean>(true);
  const [expandResult, setExpandResult] = useState<boolean>(false);
  const [exportingDocx, setExportingDocx] = useState<boolean>(false);
  const [savingArchive, setSavingArchive] = useState<boolean>(false);

  // Archive & TP Bank state
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveSubjectFilter, setArchiveSubjectFilter] = useState<string>('ALL');
  const [deleteTarget, setDeleteTarget] = useState<TeachingModule | null>(null);
  const [printPreviewModule, setPrintPreviewModule] = useState<TeachingModule | null>(null);
  const [bankTpLocal, setBankTpLocal] = useState<BankTpItem[]>(() => loadBankTpFromStorage());

  const outputRef = useRef<HTMLDivElement | null>(null);

  // Persist biodata ke localStorage setiap ada perubahan
  const updateBiodataField = (field: BiodataFieldKey, value: string) => {
    setBiodata((prev) => {
      const next = { ...prev, [field]: value };
      try {
        localStorage.setItem(LAST_BIODATA_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const commitBiodataHistory = (currentBio: Record<BiodataFieldKey, string>) => {
    try {
      const prevHist = readBiodataHistoryFromStorage();
      const nextHist: Partial<Record<BiodataFieldKey, string[]>> = { ...prevHist };
      for (const field of BIODATA_FIELDS) {
        const val = (currentBio[field] || '').trim();
        if (!val) continue;
        const list = Array.isArray(nextHist[field]) ? [...(nextHist[field] ?? [])] : [];
        if (!list.includes(val)) {
          list.unshift(val);
          if (list.length > 15) list.pop();
          nextHist[field] = list;
        }
      }
      localStorage.setItem(LAST_BIODATA_STORAGE_KEY, JSON.stringify(currentBio));
      localStorage.setItem(HISTORY_BIODATA_STORAGE_KEY, JSON.stringify(nextHist));
      setBiodataHistory(nextHist);
    } catch {
      // Ignore storage errors
    }
  };

  const handleClearSavedBiodata = () => {
    try {
      localStorage.removeItem(LAST_BIODATA_STORAGE_KEY);
      localStorage.removeItem(HISTORY_BIODATA_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setBiodata({
      sekolah: '',
      tglBuat: '',
      namaKepsek: '',
      nipKepsek: '',
      namaGuru: '',
      nipGuru: '',
    });
    setBiodataHistory({});
    setConfirmClearHistory(false);
    onNotify('info', 'Semua biodata & riwayat saran ketik tersimpan telah dihapus.');
  };

  const handleFillFromSchoolConfig = () => {
    const next: Record<BiodataFieldKey, string> = {
      sekolah: db.config.namaSekolah || '',
      tglBuat: `${db.config.kota ? `${db.config.kota}, ` : ''}${formatPrintDateDMY()}`,
      namaKepsek: db.config.kepalaSekolah || '',
      nipKepsek: db.config.nipKepalaSekolah || '',
      namaGuru: currentUser.nama || '',
      nipGuru: inferUserNip(currentUser, db) || '',
    };
    setBiodata(next);
    try {
      localStorage.setItem(LAST_BIODATA_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
    onNotify('success', 'Biodata diisi otomatis dari Profil Sekolah & Akun Guru aktif.');
  };

  // Sinkronisasi ketika Mapel atau Kelas/Semester berubah
  const handleMapelOrKelasChange = (nextMapel: string, nextKelasSem: string) => {
    setMapel(nextMapel);
    setKelasSem(nextKelasSem);
    const nextTopics = getMateriOptionsFor(nextMapel, nextKelasSem);
    const nextTopic = nextTopics[0] ?? 'CUSTOM';
    setMateriSelect(nextTopic);
    const nextTps = getTpOptionsFor(nextMapel, nextKelasSem, nextTopic, materiCustom);
    const defaultChecked = nextTps.slice(0, 2);
    setCheckedTpList(defaultChecked);
    if (!autoAiTp) {
      setTpText(defaultChecked.map((t, i) => `${i + 1}. ${t}`).join('\n'));
    }
  };

  // Sinkronisasi ketika Materi Select berubah
  const handleMateriSelectChange = (val: string) => {
    setMateriSelect(val);
    const nextTps = getTpOptionsFor(mapel, kelasSem, val, materiCustom);
    const defaultChecked = nextTps.slice(0, 2);
    setCheckedTpList(defaultChecked);
    if (!autoAiTp) {
      setTpText(defaultChecked.map((t, i) => `${i + 1}. ${t}`).join('\n'));
    }
    if (val === 'CUSTOM') {
      setTimeout(() => materiCustomInputRef.current?.focus(), 20);
    }
  };

  // Sinkronisasi ketika Materi Custom berubah
  useEffect(() => {
    if (materiSelect !== 'CUSTOM') return;
    const nextTps = getTpOptionsFor(mapel, kelasSem, 'CUSTOM', materiCustom);
    const defaultChecked = nextTps.slice(0, 2);
    setCheckedTpList(defaultChecked);
    if (!autoAiTp) {
      setTpText(defaultChecked.map((t, i) => `${i + 1}. ${t}`).join('\n'));
    }
  }, [materiCustom, materiSelect, mapel, kelasSem, autoAiTp]);

  const handleToggleTpCheckbox = (tpValue: string) => {
    if (autoAiTp) return;
    setCheckedTpList((prev) => {
      const next = prev.includes(tpValue)
        ? prev.filter((t) => t !== tpValue)
        : [...prev, tpValue];
      const ordered = tpOptions.filter((opt) => next.includes(opt));
      setTpText(ordered.map((t, idx) => `${idx + 1}. ${t}`).join('\n'));
      return ordered;
    });
  };

  const handleToggleAutoAiTp = (checked: boolean) => {
    setAutoAiTp(checked);
    if (!checked) {
      const ordered = tpOptions.filter((opt) => checkedTpList.includes(opt));
      setTpText(ordered.map((t, idx) => `${idx + 1}. ${t}`).join('\n'));
    }
  };

  const handleToggleDpl = (val: string) => {
    setDplList((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val],
    );
  };

  const currentFormInput: ModulGeneratorFormInput = useMemo(() => {
    const resolvedMateri =
      materiSelect === 'CUSTOM' ? materiCustom.trim() || '[Materi Pokok]' : materiSelect;
    return {
      sekolah: biodata.sekolah,
      tglBuat: biodata.tglBuat,
      namaKepsek: biodata.namaKepsek,
      nipKepsek: biodata.nipKepsek,
      namaGuru: biodata.namaGuru,
      nipGuru: biodata.nipGuru,
      mapel,
      kelasSem,
      materi: resolvedMateri,
      jmlPertemuan: Math.max(1, Math.min(12, Number(jmlPertemuan) || 2)),
      jpPertemuan: jpPertemuan.trim() || '2 x 40 menit',
      targetSiswa,
      diferensiasi: diferensiasi.trim() || '32 siswa | Diferensiasi Konten, Proses, dan Produk',
      autoAiTp,
      tpInput: autoAiTp ? '' : tpText,
      metode,
      useSSK,
      sskTema,
      dplList: dplList.length > 0 ? dplList : ['Penalaran Kritis', 'Kolaborasi', 'Komunikasi'],
      bentukSoal,
      jmlSoal: Math.max(1, Math.min(30, Number(jmlSoal) || 6)),
      levelC,
    };
  }, [
    biodata,
    mapel,
    kelasSem,
    materiSelect,
    materiCustom,
    jmlPertemuan,
    jpPertemuan,
    targetSiswa,
    diferensiasi,
    autoAiTp,
    tpText,
    metode,
    useSSK,
    sskTema,
    dplList,
    bentukSoal,
    jmlSoal,
    levelC,
  ]);

  const exactPromptText = useMemo(
    () => buildModulPromptFromHtmlSpec(currentFormInput),
    [currentFormInput],
  );

  const handleGenerateModul = async () => {
    if (materiSelect === 'CUSTOM' && !materiCustom.trim()) {
      onNotify('error', 'Ketik topik / sub-materi manual terlebih dahulu.');
      materiCustomInputRef.current?.focus();
      return;
    }

    commitBiodataHistory(biodata);
    setAiError(null);
    setGenerating(true);

    try {
      const result = await generateFullModulAjarAi(currentFormInput);
      setGeneratedModul(result);
      onNotify(
        'success',
        `Modul Ajar "${result.identitas.materi}" berhasil disusun oleh Gemini AI.`,
      );
      setTimeout(() => {
        outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menyusun Modul Ajar dengan Gemini AI.';
      setAiError(msg);
      onNotify('error', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadDocx = async () => {
    if (!generatedModul) return;
    setExportingDocx(true);
    try {
      await exportFullModulAjarDocx(generatedModul);
      onNotify('success', 'Dokumen Modul Ajar (.docx) berhasil diunduh.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat file Word (.docx).',
      );
    } finally {
      setExportingDocx(false);
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(exactPromptText);
      onNotify('success', 'Susunan prompt generatePrompt() berhasil disalin ke clipboard.');
    } catch {
      onNotify('error', 'Gagal menyalin prompt ke clipboard.');
    }
  };

  const handleSaveToCloudArchive = async () => {
    if (!generatedModul) return;
    const matchedSubject =
      db.subjects.find(
        (s) => matchMapelOptionFromSubjectName(s.nama) === generatedModul.identitas.mapel,
      ) ??
      db.subjects.find((s) => s.id === selectedSubjectId) ??
      db.subjects[0];

    if (!matchedSubject) {
      onNotify(
        'error',
        'Belum ada daftar mata pelajaran di Master Data sekolah untuk menyimpan arsip.',
      );
      return;
    }

    const key = parseKelasSemKey(generatedModul.identitas.kelasSem);
    const [tingkatRaw, semRaw] = key.split('_');
    const tingkat: '7' | '8' | '9' =
      tingkatRaw === '8' ? '8' : tingkatRaw === '9' ? '9' : '7';
    const semester: 'Ganjil' | 'Genap' = semRaw === 'Genap' ? 'Genap' : 'Ganjil';

    const pendahuluanText = generatedModul.komponenInti.pertemuan
      .map((p) => `[Pertemuan ${p.pertemuanKe} - ${p.alokasiWaktu}]\n${p.pendahuluan}`)
      .join('\n\n')
      .slice(0, 3800);
    const intiText = generatedModul.komponenInti.pertemuan
      .map((p) => `[Pertemuan ${p.pertemuanKe} - ${p.alokasiWaktu}]\n${p.kegiatanInti}`)
      .join('\n\n')
      .slice(0, 7800);
    const penutupText = generatedModul.komponenInti.pertemuan
      .map((p) => `[Pertemuan ${p.pertemuanKe} - ${p.alokasiWaktu}]\n${p.penutup}`)
      .join('\n\n')
      .slice(0, 3800);

    const lkpdTugasText = [
      ...generatedModul.lampiran.lampiran2Lkpd.daftarSoal.map(
        (s) => `${s.nomor}. ${s.pertanyaan} [${s.levelKognitif}]`,
      ),
      '',
      'Kunci Jawaban / Pembahasan:',
      ...generatedModul.lampiran.lampiran2Lkpd.daftarSoal.map(
        (s) => `${s.nomor}. ${s.kunciJawaban}`,
      ),
    ]
      .join('\n')
      .slice(0, 7800);

    const rubrikText = generatedModul.lampiran.lampiran3Asesmen.asesmenFormatifRubrik
      .map(
        (r) =>
          `${r.aspekDpl}: (4) ${r.skor4SangatBaik} | (3) ${r.skor3Baik} | (2) ${r.skor2Cukup} | (1) ${r.skor1PerluBimbingan}`,
      )
      .join('\n')
      .slice(0, 5800);

    setSavingArchive(true);
    try {
      const payload = {
        tingkat,
        fase: 'Fase D',
        subjectId: matchedSubject.id,
        subjectNama: generatedModul.identitas.mapel.slice(0, 120),
        semester,
        tahunAjaran: db.config.tahunAjaran,
        alokasiJp: `${generatedModul.identitas.jmlPertemuan} Pertemuan (${generatedModul.identitas.jpPertemuan})`.slice(
          0,
          75,
        ),
        modelPembelajaran: mapMetodeToLearningModelType(generatedModul.identitas.metode),
        kompetensiAwal: generatedModul.informasiUmum.kompetensiAwal.slice(0, 1900),
        profilPelajarPancasila: generatedModul.identitas.dplList
          .map((d) => d.slice(0, 115))
          .slice(0, 8),
        saranaPrasarana: generatedModul.informasiUmum.saranaPrasarana.slice(0, 1900),
        targetPesertaDidik: generatedModul.informasiUmum.targetPesertaDidik.slice(0, 1900),
        topikMateri: generatedModul.identitas.materi.slice(0, 230),
        tujuanPembelajaran: generatedModul.komponenInti.tujuanPembelajaran
          .join('\n')
          .slice(0, 1150),
        pemahamanBermakna: generatedModul.komponenInti.pemahamanBermakna.slice(0, 1900),
        pertanyaanPemantik: generatedModul.komponenInti.pertanyaanPemantik
          .map((q) => q.slice(0, 380))
          .slice(0, 10),
        kegiatanPendahuluan: pendahuluanText || 'Pendahuluan pembelajaran mendalam.',
        kegiatanInti: intiText || 'Kegiatan inti sesuai sintaks model.',
        kegiatanPenutup: penutupText || 'Penutup dan refleksi pembelajaran.',
        asesmenDiagnostik: generatedModul.lampiran.lampiran3Asesmen.asesmenDiagnostik.slice(
          0,
          2900,
        ),
        asesmenFormatif: rubrikText.slice(0, 2900),
        asesmenSumatif: generatedModul.lampiran.lampiran3Asesmen.asesmenSumatifPenskoran.slice(
          0,
          2900,
        ),
        rubrikPenilaian: rubrikText,
        kktpDeskripsi: generatedModul.komponenInti.kktp.join('\n').slice(0, 2900),
        lkpdJudul: generatedModul.lampiran.lampiran2Lkpd.judul.slice(0, 230),
        lkpdPetunjuk: generatedModul.lampiran.lampiran2Lkpd.petunjuk.slice(0, 2900),
        lkpdTugas: lkpdTugasText,
        guruNama: (generatedModul.identitas.namaGuru || currentUser.nama).slice(0, 115),
        guruNip: (generatedModul.identitas.nipGuru || '').slice(0, 38),
      };

      await onSaveModule(payload);
      const updatedBank = upsertModulAjarToTpBank({
        tingkat: payload.tingkat,
        subjectId: payload.subjectId,
        subjectNama: payload.subjectNama,
        semester: payload.semester,
        topikMateri: payload.topikMateri,
        tujuanPembelajaran: payload.tujuanPembelajaran,
        kegiatanPendahuluan: payload.kegiatanPendahuluan,
        kegiatanInti: payload.kegiatanInti,
        kegiatanPenutup: payload.kegiatanPenutup,
        modelPembelajaran: payload.modelPembelajaran,
      });
      setBankTpLocal(updatedBank);
    } catch {
      // Toast handled by parent
    } finally {
      setSavingArchive(false);
    }
  };

  // Archive & TP Bank lists
  const modulesList = useMemo(() => {
    const raw = db.teachingModules ?? [];
    return raw.filter((m) => {
      if (archiveSubjectFilter !== 'ALL' && m.subjectId !== archiveSubjectFilter) {
        return false;
      }
      if (archiveSearch.trim()) {
        const q = archiveSearch.toLowerCase();
        return (
          m.topikMateri.toLowerCase().includes(q) ||
          m.tujuanPembelajaran.toLowerCase().includes(q) ||
          m.subjectNama.toLowerCase().includes(q) ||
          m.guruNama.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.teachingModules, archiveSubjectFilter, archiveSearch]);

  const allBankTpOptions = useMemo(
    () =>
      getMergedTpBankOptions({
        localItems: bankTpLocal,
        teachingModules: db.teachingModules ?? [],
        subjectCurriculums: db.subjectCurriculums,
        subjectNameById: Object.fromEntries(db.subjects.map((s) => [s.id, s.nama])),
      }),
    [bankTpLocal, db.teachingModules, db.subjectCurriculums, db.subjects],
  );

  const canModifyModule = (mod: TeachingModule) =>
    currentUser.role === 'kurikulum' ||
    mod.guruUid === currentUser.id ||
    mod.guruUid === currentUser.claimedUid;

  const currentKeyParts = parseKelasSemKey(kelasSem).split('_');

  return (
    <>
      <div className="space-y-5 no-print">
        {/* Header Hero Banner (Mengadopsi gaya HTML + estetika SiKurma) */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-700 text-white p-5 sm:p-6 shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 w-52 h-52 rounded-full bg-white/10 blur-2xl"
          />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-100 mb-1">
                <BookMarked className="w-4 h-4" />
                <span>Kurikulum Merdeka SMP · Fase D (Kelas 7–9 Ganjil &amp; Genap)</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                Generator Modul Ajar Kurikulum Merdeka (SMP)
              </h1>
              <p className="text-xs sm:text-sm text-blue-100 mt-1">
                Database lengkap <strong>12 Mata Pelajaran</strong> terpisah otomatis{' '}
                <strong>Semester Ganjil &amp; Genap (Kelas 7–9)</strong>, biodata tersimpan otomatis,
                opsi <strong>SSK</strong>, diproses langsung oleh <strong>Gemini AI</strong> dengan
                ekspor ke <strong>Word (.docx)</strong> &amp; <strong>PDF</strong>.
              </p>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-white/15 border border-white/25 backdrop-blur-xs shrink-0 self-start lg:self-auto">
              <button
                type="button"
                onClick={() => setSubTab('generator')}
                className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'generator'
                    ? 'bg-white text-blue-900 shadow-2xs'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Membuat Modul</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('archive')}
                className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'archive'
                    ? 'bg-white text-blue-900 shadow-2xs'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Arsip ({modulesList.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('cp_tp')}
                className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'cp_tp'
                    ? 'bg-white text-blue-900 shadow-2xs'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Bank CP &amp; TP Cloud</span>
              </button>
            </div>
          </div>
        </div>

        {/* Status Bar seperti file HTML */}
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Status Sistem: Gemini AI Siap Memproses &amp; Database 12 Mapel (Ganjil &amp; Genap)
              Terhubung.
            </span>
          </div>
          <span className="text-[11px] font-medium text-emerald-800">
            Biodata tersimpan otomatis di browser (localStorage)
          </span>
        </div>

        {subTab === 'generator' ? (
          <div
            className={`grid grid-cols-1 gap-6 items-start ${
              expandResult ? '' : 'xl:grid-cols-12'
            }`}
          >
            {/* KOLOM KIRI: FORM INPUT LENGKAP DARI HTML */}
            <div
              className={`bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6 ${
                expandResult ? '' : 'xl:col-span-5'
              }`}
            >
              {/* 1. Identitas Sekolah & Pengesahan */}
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-slate-200 pb-2.5 mb-4">
                  <h2 className="font-display text-base font-bold text-blue-800">
                    1. Identitas Sekolah &amp; Pengesahan
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleFillFromSchoolConfig}
                      className="px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 transition-colors"
                      title="Ambil nama sekolah, kepala sekolah, dan guru dari pengaturan SiKurma"
                    >
                      Isi Profil Sekolah
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearHistory(true)}
                      className="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-600 border border-slate-300 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200 transition-colors"
                      title="Hapus semua biodata & riwayat tersimpan"
                    >
                      Hapus Riwayat
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="ma-sekolah"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Nama Satuan Pendidikan (SMP)
                    </label>
                    <input
                      id="ma-sekolah"
                      type="text"
                      list="hist_sekolah"
                      value={biodata.sekolah}
                      onChange={(e) => updateBiodataField('sekolah', e.target.value)}
                      placeholder="Contoh: SMP Negeri 4 Sukowono"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                    <datalist id="hist_sekolah">
                      {(biodataHistory.sekolah ?? []).map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="ma-tglBuat"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Tempat &amp; Tanggal Pengesahan (Bawah)
                    </label>
                    <input
                      id="ma-tglBuat"
                      type="text"
                      list="hist_tglBuat"
                      value={biodata.tglBuat}
                      onChange={(e) => updateBiodataField('tglBuat', e.target.value)}
                      placeholder="Contoh: Sukowono, 12 Desember 2026"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                    <datalist id="hist_tglBuat">
                      {(biodataHistory.tglBuat ?? []).map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="ma-namaKepsek"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Nama Kepala Sekolah &amp; Gelar
                    </label>
                    <input
                      id="ma-namaKepsek"
                      type="text"
                      list="hist_namaKepsek"
                      value={biodata.namaKepsek}
                      onChange={(e) => updateBiodataField('namaKepsek', e.target.value)}
                      placeholder="Contoh: Dwi Ratna Purwitasari, M.Pd"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                    <datalist id="hist_namaKepsek">
                      {(biodataHistory.namaKepsek ?? []).map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="ma-nipKepsek"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      NIP Kepala Sekolah
                    </label>
                    <input
                      id="ma-nipKepsek"
                      type="text"
                      list="hist_nipKepsek"
                      value={biodata.nipKepsek}
                      onChange={(e) => updateBiodataField('nipKepsek', e.target.value)}
                      placeholder="Contoh: 197601292008012011"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                    <datalist id="hist_nipKepsek">
                      {(biodataHistory.nipKepsek ?? []).map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="ma-namaGuru"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Nama Guru Mapel &amp; Gelar
                    </label>
                    <input
                      id="ma-namaGuru"
                      type="text"
                      list="hist_namaGuru"
                      value={biodata.namaGuru}
                      onChange={(e) => updateBiodataField('namaGuru', e.target.value)}
                      placeholder="Contoh: Raffri Setiawan, S.S"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                    <datalist id="hist_namaGuru">
                      {(biodataHistory.namaGuru ?? []).map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="ma-nipGuru"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      NIP Guru Mapel
                    </label>
                    <input
                      id="ma-nipGuru"
                      type="text"
                      list="hist_nipGuru"
                      value={biodata.nipGuru}
                      onChange={(e) => updateBiodataField('nipGuru', e.target.value)}
                      placeholder="Contoh: 198803012025211017"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                    <datalist id="hist_nipGuru">
                      {(biodataHistory.nipGuru ?? []).map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </section>

              {/* 2. Materi Kurikulum Merdeka & Pemilihan TP */}
              <section>
                <h2 className="font-display text-base font-bold text-blue-800 border-b-2 border-slate-200 pb-2 mb-4">
                  2. Materi Kurikulum Merdeka &amp; Pemilihan TP
                </h2>

                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="ma-mapel"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Mata Pelajaran
                      </label>
                      <select
                        id="ma-mapel"
                        value={mapel}
                        onChange={(e) => handleMapelOrKelasChange(e.target.value, kelasSem)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      >
                        {MAPEL_OPTIONS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="ma-kelasSem"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Kelas / Semester (Fase D)
                      </label>
                      <select
                        id="ma-kelasSem"
                        value={kelasSem}
                        onChange={(e) => handleMapelOrKelasChange(mapel, e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      >
                        {KELAS_SEM_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <label
                        htmlFor="ma-materiSelect"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Pilih Materi Pokok Kurikulum Merdeka
                      </label>
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">
                        Kelas {currentKeyParts[0]} • Semester {currentKeyParts[1]}
                      </span>
                    </div>
                    <select
                      id="ma-materiSelect"
                      value={materiSelect}
                      onChange={(e) => handleMateriSelectChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    >
                      {materiOptions.map((topic) => (
                        <option key={topic} value={topic}>
                          {topic}
                        </option>
                      ))}
                      <option value="CUSTOM">
                        Ketik Topik / Sub-Materi Sendiri (Manual)...
                      </option>
                    </select>
                    {materiSelect === 'CUSTOM' && (
                      <input
                        ref={materiCustomInputRef}
                        type="text"
                        value={materiCustom}
                        onChange={(e) => setMateriCustom(e.target.value)}
                        placeholder="Ketik topik/materi spesifik Anda di sini..."
                        className="mt-2 w-full px-3 py-2 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    )}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-slate-700">
                        Pilih &amp; Tentukan Tujuan Pembelajaran (TP)
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">
                        Centang TP yang Dipakai
                      </span>
                    </div>

                    <div
                      className={`p-3 rounded-lg border border-slate-300 bg-slate-50 transition-opacity ${
                        autoAiTp ? 'opacity-50 pointer-events-none' : 'opacity-100'
                      }`}
                    >
                      <p className="text-xs font-semibold text-blue-800 mb-2">
                        Daftar TP Rekomendasi Fase D (Centang yang ingin dimasukkan ke Modul):
                      </p>
                      <div className="space-y-2">
                        {tpOptions.map((tpItem) => {
                          const checked = checkedTpList.includes(tpItem);
                          return (
                            <label
                              key={tpItem}
                              className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-800 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={autoAiTp}
                                onChange={() => handleToggleTpCheckbox(tpItem)}
                                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
                              />
                              <span>{tpItem}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-2.5 p-2.5 rounded-lg bg-blue-50 border border-blue-200">
                      <label className="flex items-start gap-2 text-xs sm:text-[13px] font-semibold text-blue-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoAiTp}
                          onChange={(e) => handleToggleAutoAiTp(e.target.checked)}
                          className="w-4 h-4 mt-0.5 rounded border-blue-300 text-blue-700 focus:ring-blue-600 shrink-0"
                        />
                        <span>
                          Mode Otomatis AI: Biarkan AI merumuskan sendiri TP berdasarkan CP Fase D
                          terbaru
                        </span>
                      </label>
                    </div>

                    <label
                      htmlFor="ma-tp-text"
                      className="block text-xs font-semibold text-slate-600 mt-2.5 mb-1"
                    >
                      Daftar TP Terpilih (Dapat diedit atau ditambah baris baru secara manual):
                    </label>
                    <textarea
                      id="ma-tp-text"
                      rows={4}
                      disabled={autoAiTp}
                      value={
                        autoAiTp
                          ? '[Otomatis dirumuskan oleh AI berdasarkan Capaian Pembelajaran (CP) Fase D Kurikulum Merdeka terbaru]'
                          : tpText
                      }
                      onChange={(e) => setTpText(e.target.value)}
                      placeholder="Silakan centang minimal satu TP di atas atau ketik TP Anda secara manual di sini..."
                      className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 ${
                        autoAiTp ? 'bg-slate-200 text-slate-600' : 'bg-white'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="ma-jmlPertemuan"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Jumlah Pertemuan
                      </label>
                      <input
                        id="ma-jmlPertemuan"
                        type="number"
                        min={1}
                        max={12}
                        value={jmlPertemuan}
                        onChange={(e) =>
                          setJmlPertemuan(Math.max(1, Math.min(12, Number(e.target.value) || 1)))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="ma-jpPertemuan"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Alokasi Waktu per Pertemuan
                      </label>
                      <input
                        id="ma-jpPertemuan"
                        type="text"
                        value={jpPertemuan}
                        onChange={(e) => setJpPertemuan(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="ma-targetSiswa"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Kategori Target Peserta Didik
                      </label>
                      <select
                        id="ma-targetSiswa"
                        value={targetSiswa}
                        onChange={(e) => setTargetSiswa(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      >
                        {TARGET_SISWA_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="ma-diferensiasi"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Jumlah Siswa &amp; Fokus Diferensiasi
                      </label>
                      <input
                        id="ma-diferensiasi"
                        type="text"
                        value={diferensiasi}
                        onChange={(e) => setDiferensiasi(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* 3. Metode, SSK (Opsional), DPL & Spesifikasi LKPD */}
              <section>
                <h2 className="font-display text-base font-bold text-blue-800 border-b-2 border-slate-200 pb-2 mb-4">
                  3. Metode, SSK (Opsional), DPL &amp; Spesifikasi LKPD
                </h2>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="ma-metode"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Model / Metode Pembelajaran (Otomatis menggunakan sintak resmi)
                    </label>
                    <select
                      id="ma-metode"
                      value={metode}
                      onChange={(e) => setMetode(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    >
                      {METODE_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Opsi SSK */}
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <label className="flex items-start gap-2 text-xs sm:text-sm font-bold text-emerald-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useSSK}
                        onChange={(e) => setUseSSK(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded border-emerald-300 text-emerald-700 focus:ring-emerald-600 shrink-0"
                      />
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span>Integrasikan Unsur SSK (Sekolah Siaga Kependudukan)</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-200/80 text-emerald-900 text-[10px] font-bold">
                          Opsional
                        </span>
                      </span>
                    </label>

                    {useSSK && (
                      <div className="mt-2.5">
                        <label
                          htmlFor="ma-sskTema"
                          className="block text-xs font-semibold text-emerald-900 mb-1"
                        >
                          Pilih Fokus Materi Kependudukan (SSK):
                        </label>
                        <select
                          id="ma-sskTema"
                          value={sskTema}
                          onChange={(e) => setSskTema(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        >
                          {SSK_TEMA_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* 8 Dimensi Profil Lulusan */}
                  <div>
                    <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Dimensi Profil Lulusan (DPL) yang Dinilai (Pilih 2–4)
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                      {DPL_OPTIONS.map((dpl) => {
                        const checked = dplList.includes(dpl.value);
                        return (
                          <label
                            key={dpl.value}
                            className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-800 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleDpl(dpl.value)}
                              className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
                            />
                            <span>{dpl.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Spesifikasi LKPD */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="ma-bentukSoal"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Bentuk Soal LKPD
                      </label>
                      <select
                        id="ma-bentukSoal"
                        value={bentukSoal}
                        onChange={(e) => setBentukSoal(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      >
                        {BENTUK_SOAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="ma-jmlSoal"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Jumlah Soal LKPD
                      </label>
                      <input
                        id="ma-jmlSoal"
                        type="number"
                        min={1}
                        max={30}
                        value={jmlSoal}
                        onChange={(e) =>
                          setJmlSoal(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="ma-levelC"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Distribusi Level Kognitif Soal (C1 - C6)
                    </label>
                    <select
                      id="ma-levelC"
                      value={levelC}
                      onChange={(e) => setLevelC(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    >
                      {LEVEL_C_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleGenerateModul}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-xl shadow-sm transition-colors"
                  >
                    {generating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Gemini AI Sedang Menyusun Modul Ajar Lengkap...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Buat Modul Ajar</span>
                      </>
                    )}
                  </button>
                </div>
              </section>
            </div>

            {/* KOLOM KANAN: HASIL MODUL AJAR LANGSUNG DARI GEMINI AI */}
            <div
              ref={outputRef}
              className={`bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4 ${
                expandResult ? '' : 'xl:col-span-7'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-slate-200 pb-3">
                <div>
                  <h2 className="font-display text-base font-bold text-blue-800">
                    4. Hasil Modul Ajar Lengkap (Gemini AI)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Informasi Umum, Komponen Inti dengan sintaks {metode}, Lampiran 1–5, dan Blok
                    Tanda Tangan siap ekspor Word (.docx) &amp; PDF.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowPromptDrawer((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>{showPromptDrawer ? 'Tutup Prompt' : 'Lihat Prompt'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandResult((prev) => !prev)}
                    className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors"
                  >
                    {expandResult ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>2 Kolom</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Perlebar Hasil</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {showPromptDrawer && (
                <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Susunan Prompt Aktif (generatePrompt)
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors"
                    >
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      <span>Salin Prompt</span>
                    </button>
                  </div>
                  <pre className="text-[11px] leading-relaxed whitespace-pre-wrap font-mono max-h-64 overflow-y-auto text-slate-200">
                    {exactPromptText}
                  </pre>
                </div>
              )}

              {aiError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm space-y-1.5"
                >
                  <p className="font-bold">Gagal menyusun Modul Ajar dengan Gemini AI</p>
                  <p>{aiError}</p>
                  <button
                    type="button"
                    onClick={handleGenerateModul}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-lg hover:bg-rose-800 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Coba Buat Ulang</span>
                  </button>
                </div>
              )}

              {generating && (
                <div className="py-16 px-4 text-center space-y-3 bg-blue-50/50 border border-blue-100 rounded-xl">
                  <Loader2 className="w-10 h-10 text-blue-700 animate-spin mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-900">
                      Menyusun Modul Ajar Lengkap ({currentFormInput.mapel})...
                    </p>
                    <p className="text-xs text-slate-600 max-w-md mx-auto">
                      Gemini AI sedang merancang Informasi Umum, {currentFormInput.jmlPertemuan}{' '}
                      pertemuan bersintaks {currentFormInput.metode} dengan pendekatan Pembelajaran
                      Mendalam, LKPD ({currentFormInput.jmlSoal} soal), dan Lampiran 1–5.
                    </p>
                  </div>
                </div>
              )}

              {!generating && !generatedModul && (
                <div className="py-14 px-5 text-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/70 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center mx-auto">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-sm sm:text-base font-bold text-slate-800">
                      Belum Ada Modul Ajar yang Ditampilkan
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                      Lengkapi identitas sekolah, pilih mata pelajaran &amp; kelas/semester, centang
                      TP atau aktifkan Mode Otomatis AI, lalu klik tombol{' '}
                      <strong className="text-blue-800">&ldquo;Buat Modul Ajar&rdquo;</strong> di
                      sebelah kiri.
                    </p>
                  </div>
                </div>
              )}

              {!generating && generatedModul && (
                <div className="space-y-5">
                  {/* Toolbar Aksi Ekspor */}
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <button
                      type="button"
                      disabled={exportingDocx}
                      onClick={handleDownloadDocx}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg shadow-2xs transition-colors"
                    >
                      {exportingDocx ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                      <span>Download Word (.docx)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => exportFullModulAjarPDF(generatedModul)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-2xs transition-colors"
                    >
                      <FileDown className="w-4 h-4" />
                      <span>Download PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak PDF</span>
                    </button>

                    <button
                      type="button"
                      disabled={savingArchive}
                      onClick={handleSaveToCloudArchive}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors ml-auto"
                    >
                      {savingArchive ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Simpan ke Arsip</span>
                    </button>
                  </div>

                  {/* Dokumen Lengkap Modul Ajar di Layar */}
                  <article className="border border-slate-300 rounded-xl p-4 sm:p-6 bg-white space-y-6 text-slate-800 text-xs sm:text-[13px] leading-relaxed">
                    {/* Kop Dokumen */}
                    <header className="text-center border-b-2 border-slate-900 pb-3 space-y-0.5">
                      <h3 className="text-sm sm:text-base font-bold uppercase text-slate-900">
                        MODUL AJAR KURIKULUM MERDEKA
                      </h3>
                      <p className="text-sm font-bold uppercase text-blue-900">
                        {generatedModul.identitas.sekolah}
                      </p>
                      <p className="text-xs text-slate-600">
                        {generatedModul.identitas.mapel} · {generatedModul.identitas.kelasSem} ·{' '}
                        {generatedModul.identitas.materi}
                      </p>
                    </header>

                    {/* 1. INFORMASI UMUM */}
                    <section className="space-y-3">
                      <h4 className="px-3 py-1.5 rounded bg-blue-900 text-white font-bold text-xs sm:text-sm uppercase tracking-wide">
                        1. INFORMASI UMUM
                      </h4>

                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse border border-slate-300 text-xs sm:text-[13px]">
                          <tbody>
                            <tr>
                              <th className="w-1/3 border border-slate-300 bg-slate-50 px-3 py-1.5 text-left font-semibold">
                                Satuan Pendidikan
                              </th>
                              <td className="border border-slate-300 px-3 py-1.5">
                                {generatedModul.identitas.sekolah}
                              </td>
                            </tr>
                            <tr>
                              <th className="border border-slate-300 bg-slate-50 px-3 py-1.5 text-left font-semibold">
                                Nama Penyusun
                              </th>
                              <td className="border border-slate-300 px-3 py-1.5">
                                {generatedModul.identitas.namaGuru} (NIP.{' '}
                                {generatedModul.identitas.nipGuru || '-'})
                              </td>
                            </tr>
                            <tr>
                              <th className="border border-slate-300 bg-slate-50 px-3 py-1.5 text-left font-semibold">
                                Mata Pelajaran
                              </th>
                              <td className="border border-slate-300 px-3 py-1.5 font-semibold">
                                {generatedModul.identitas.mapel}
                              </td>
                            </tr>
                            <tr>
                              <th className="border border-slate-300 bg-slate-50 px-3 py-1.5 text-left font-semibold">
                                Fase / Kelas / Semester
                              </th>
                              <td className="border border-slate-300 px-3 py-1.5">
                                {generatedModul.identitas.kelasSem}
                              </td>
                            </tr>
                            <tr>
                              <th className="border border-slate-300 bg-slate-50 px-3 py-1.5 text-left font-semibold">
                                Materi Pokok / Topik
                              </th>
                              <td className="border border-slate-300 px-3 py-1.5 font-semibold">
                                {generatedModul.identitas.materi}
                              </td>
                            </tr>
                            <tr>
                              <th className="border border-slate-300 bg-slate-50 px-3 py-1.5 text-left font-semibold">
                                Alokasi Waktu
                              </th>
                              <td className="border border-slate-300 px-3 py-1.5">
                                {generatedModul.identitas.jmlPertemuan} Pertemuan (
                                {generatedModul.identitas.jpPertemuan} per pertemuan)
                              </td>
                            </tr>
                            <tr>
                              <th className="border border-slate-300 bg-slate-50 px-3 py-1.5 text-left font-semibold">
                                Model Pembelajaran
                              </th>
                              <td className="border border-slate-300 px-3 py-1.5">
                                {generatedModul.identitas.metode}
                              </td>
                            </tr>
                            <tr>
                              <th className="border border-slate-300 bg-slate-50 px-3 py-1.5 text-left font-semibold">
                                Pendekatan
                              </th>
                              <td className="border border-slate-300 px-3 py-1.5">
                                Pembelajaran Mendalam (Deep Learning): Berkesadaran (Mindful),
                                Bermakna (Meaningful), Menggembirakan (Joyful)
                                {generatedModul.identitas.useSSK && (
                                  <span className="block text-emerald-800 font-semibold mt-0.5">
                                    + Integrasi Sekolah Siaga Kependudukan (SSK:{' '}
                                    {generatedModul.identitas.sskTema})
                                  </span>
                                )}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1">A. Kompetensi Awal</h5>
                        <p className="whitespace-pre-line">
                          {generatedModul.informasiUmum.kompetensiAwal || '-'}
                        </p>
                      </div>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1.5">
                          B. Dimensi Profil Lulusan (DPL)
                        </h5>
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse border border-slate-300 text-xs sm:text-[13px]">
                            <thead>
                              <tr className="bg-blue-50">
                                <th className="w-1/3 border border-slate-300 px-3 py-1.5 text-left font-bold text-blue-950">
                                  Dimensi Profil Lulusan
                                </th>
                                <th className="border border-slate-300 px-3 py-1.5 text-left font-bold text-blue-950">
                                  Indikator Perilaku yang Diamati
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {generatedModul.informasiUmum.dimensiProfilLulusan.map((d, idx) => (
                                <tr key={idx}>
                                  <td className="border border-slate-300 px-3 py-1.5 font-semibold align-top">
                                    {d.dimensi}
                                  </td>
                                  <td className="border border-slate-300 px-3 py-1.5 whitespace-pre-line align-top">
                                    {d.indikator}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1">C. Sarana dan Prasarana</h5>
                        <p className="whitespace-pre-line">
                          {generatedModul.informasiUmum.saranaPrasarana || '-'}
                        </p>
                      </div>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1">
                          D. Target Peserta Didik &amp; Strategi Diferensiasi
                        </h5>
                        <p className="whitespace-pre-line">
                          {generatedModul.informasiUmum.targetPesertaDidik || '-'}
                        </p>
                      </div>
                    </section>

                    {/* 2. KOMPONEN INTI */}
                    <section className="space-y-3">
                      <h4 className="px-3 py-1.5 rounded bg-blue-900 text-white font-bold text-xs sm:text-sm uppercase tracking-wide">
                        2. KOMPONEN INTI
                      </h4>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1">A. Tujuan Pembelajaran (TP)</h5>
                        <ol className="list-decimal pl-5 space-y-1">
                          {generatedModul.komponenInti.tujuanPembelajaran.map((tp, idx) => (
                            <li key={idx}>{tp}</li>
                          ))}
                        </ol>
                      </div>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1">
                          B. Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)
                        </h5>
                        <ol className="list-decimal pl-5 space-y-1">
                          {generatedModul.komponenInti.kktp.map((k, idx) => (
                            <li key={idx}>{k}</li>
                          ))}
                        </ol>
                      </div>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1">C. Pemahaman Bermakna</h5>
                        <p className="whitespace-pre-line">
                          {renderTaggedText(generatedModul.komponenInti.pemahamanBermakna || '-')}
                        </p>
                      </div>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1">D. Pertanyaan Pemantik</h5>
                        <ol className="list-decimal pl-5 space-y-1">
                          {generatedModul.komponenInti.pertanyaanPemantik.map((q, idx) => (
                            <li key={idx}>{q}</li>
                          ))}
                        </ol>
                      </div>

                      <div className="space-y-3">
                        <h5 className="font-bold text-blue-900">
                          E. Kegiatan Pembelajaran ({generatedModul.identitas.metode})
                        </h5>
                        {generatedModul.komponenInti.pertemuan.map((pt) => (
                          <div
                            key={pt.pertemuanKe}
                            className="border border-slate-300 rounded-lg overflow-hidden"
                          >
                            <div className="px-3 py-2 bg-slate-100 border-b border-slate-300 font-bold text-slate-900">
                              Pertemuan Ke-{pt.pertemuanKe} ({pt.alokasiWaktu})
                            </div>
                            <div className="divide-y divide-slate-200">
                              <div className="p-3">
                                <p className="font-bold text-slate-900 mb-1">1. Pendahuluan</p>
                                <p className="whitespace-pre-line">
                                  {renderTaggedText(pt.pendahuluan)}
                                </p>
                              </div>
                              <div className="p-3 bg-blue-50/30">
                                <p className="font-bold text-blue-950 mb-1">
                                  2. Kegiatan Inti (Sintaks {generatedModul.identitas.metode})
                                </p>
                                <p className="whitespace-pre-line">
                                  {renderTaggedText(pt.kegiatanInti)}
                                </p>
                              </div>
                              <div className="p-3">
                                <p className="font-bold text-slate-900 mb-1">3. Penutup</p>
                                <p className="whitespace-pre-line">
                                  {renderTaggedText(pt.penutup)}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div>
                        <h5 className="font-bold text-blue-900 mb-1.5">
                          F. Refleksi Peserta Didik dan Pendidik
                        </h5>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                            <p className="font-bold text-slate-900 mb-1">Refleksi Peserta Didik</p>
                            <p className="whitespace-pre-line">
                              {generatedModul.komponenInti.refleksiPesertaDidik || '-'}
                            </p>
                          </div>
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                            <p className="font-bold text-slate-900 mb-1">Refleksi Pendidik</p>
                            <p className="whitespace-pre-line">
                              {generatedModul.komponenInti.refleksiPendidik || '-'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* 3. LAMPIRAN LENGKAP (1 - 5) */}
                    <section className="space-y-4">
                      <h4 className="px-3 py-1.5 rounded bg-blue-900 text-white font-bold text-xs sm:text-sm uppercase tracking-wide">
                        3. LAMPIRAN LENGKAP
                      </h4>

                      {/* Lampiran 1 */}
                      <div className="border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                        <h5 className="font-bold text-blue-900">
                          Lampiran 1: Bahan Bacaan Guru dan Peserta Didik
                        </h5>
                        <p className="whitespace-pre-line">
                          {renderTaggedText(generatedModul.lampiran.lampiran1BahanBacaan || '-')}
                        </p>
                      </div>

                      {/* Lampiran 2: LKPD */}
                      <div className="border border-slate-200 rounded-lg p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="font-bold text-blue-900">
                            Lampiran 2: Lembar Kerja Peserta Didik (LKPD) —{' '}
                            {generatedModul.lampiran.lampiran2Lkpd.judul}
                          </h5>
                          <button
                            type="button"
                            onClick={() => setShowKunciJawaban((prev) => !prev)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-md"
                          >
                            {showKunciJawaban ? (
                              <>
                                <EyeOff className="w-3 h-3" />
                                <span>Sembunyikan Kunci</span>
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" />
                                <span>Tampilkan Kunci</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs space-y-1">
                          <p>
                            <strong>Identitas Siswa:</strong> Nama: ............................................
                            &nbsp;&nbsp; Kelas: ......... &nbsp;&nbsp; Kelompok: ......
                          </p>
                          <p>
                            <strong>Tujuan:</strong>{' '}
                            {generatedModul.lampiran.lampiran2Lkpd.tujuan || '-'}
                          </p>
                          <p className="whitespace-pre-line">
                            <strong>Petunjuk Kerja:</strong>{' '}
                            {generatedModul.lampiran.lampiran2Lkpd.petunjuk || '-'}
                          </p>
                        </div>

                        <div className="space-y-2.5">
                          <p className="font-bold text-slate-900">
                            Soal / Tugas ({generatedModul.identitas.bentukSoal}):
                          </p>
                          {generatedModul.lampiran.lampiran2Lkpd.daftarSoal.map((soal) => (
                            <div
                              key={soal.nomor}
                              className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-1"
                            >
                              <p className="whitespace-pre-line">
                                <span className="font-bold">{soal.nomor}. </span>
                                {renderTaggedText(soal.pertanyaan)}{' '}
                                <span className="inline-block px-1.5 py-0.5 rounded bg-violet-100 text-violet-900 font-mono font-bold text-[11px] border border-violet-200">
                                  [{soal.levelKognitif}]
                                </span>
                              </p>
                            </div>
                          ))}
                        </div>

                        {showKunciJawaban && (
                          <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                            <p className="font-bold text-emerald-950">
                              Kunci Jawaban / Pembahasan Singkat LKPD
                            </p>
                            {generatedModul.lampiran.lampiran2Lkpd.daftarSoal.map((soal) => (
                              <p key={soal.nomor} className="whitespace-pre-line text-xs">
                                <strong>
                                  {soal.nomor}. [{soal.levelKognitif}]
                                </strong>{' '}
                                {soal.kunciJawaban}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Lampiran 3 */}
                      <div className="border border-slate-200 rounded-lg p-3.5 space-y-3">
                        <h5 className="font-bold text-blue-900">
                          Lampiran 3: Instrumen Asesmen &amp; Rubrik Penilaian
                        </h5>

                        <div>
                          <p className="font-bold text-slate-900 mb-0.5">
                            1) Asesmen Diagnostik (Awal)
                          </p>
                          <p className="whitespace-pre-line">
                            {generatedModul.lampiran.lampiran3Asesmen.asesmenDiagnostik || '-'}
                          </p>
                        </div>

                        <div>
                          <p className="font-bold text-slate-900 mb-1.5">
                            2) Asesmen Formatif (Rubrik Observasi DPL Skala 1–4)
                          </p>
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse border border-slate-300 text-xs">
                              <thead>
                                <tr className="bg-blue-50 text-blue-950">
                                  <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                                    Aspek DPL
                                  </th>
                                  <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                                    Skor 4 (Sangat Baik)
                                  </th>
                                  <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                                    Skor 3 (Baik)
                                  </th>
                                  <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                                    Skor 2 (Cukup)
                                  </th>
                                  <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                                    Skor 1 (Perlu Bimbingan)
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {generatedModul.lampiran.lampiran3Asesmen.asesmenFormatifRubrik.map(
                                  (r, idx) => (
                                    <tr key={idx}>
                                      <td className="border border-slate-300 px-2.5 py-1.5 font-semibold align-top">
                                        {r.aspekDpl}
                                      </td>
                                      <td className="border border-slate-300 px-2.5 py-1.5 align-top">
                                        {r.skor4SangatBaik}
                                      </td>
                                      <td className="border border-slate-300 px-2.5 py-1.5 align-top">
                                        {r.skor3Baik}
                                      </td>
                                      <td className="border border-slate-300 px-2.5 py-1.5 align-top">
                                        {r.skor2Cukup}
                                      </td>
                                      <td className="border border-slate-300 px-2.5 py-1.5 align-top">
                                        {r.skor1PerluBimbingan}
                                      </td>
                                    </tr>
                                  ),
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div>
                          <p className="font-bold text-slate-900 mb-0.5">
                            3) Asesmen Sumatif (Pedoman Penskoran &amp; Rumus Nilai Akhir)
                          </p>
                          <p className="whitespace-pre-line">
                            {generatedModul.lampiran.lampiran3Asesmen.asesmenSumatifPenskoran ||
                              '-'}
                          </p>
                        </div>
                      </div>

                      {/* Lampiran 4 */}
                      <div className="border border-slate-200 rounded-lg p-3.5 space-y-2">
                        <h5 className="font-bold text-blue-900">
                          Lampiran 4: Pengayaan dan Remedial
                        </h5>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                            <p className="font-bold text-slate-900 mb-1">Program Pengayaan</p>
                            <p className="whitespace-pre-line">
                              {generatedModul.lampiran.lampiran4PengayaanRemedial.pengayaan || '-'}
                            </p>
                          </div>
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                            <p className="font-bold text-slate-900 mb-1">Program Remedial</p>
                            <p className="whitespace-pre-line">
                              {generatedModul.lampiran.lampiran4PengayaanRemedial.remedial || '-'}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Lampiran 5 */}
                      <div className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                        <h5 className="font-bold text-blue-900">
                          Lampiran 5: Glosarium dan Daftar Pustaka
                        </h5>
                        {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.glosarium.length >
                          0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse border border-slate-300 text-xs">
                              <thead>
                                <tr className="bg-slate-50">
                                  <th className="w-1/3 border border-slate-300 px-2.5 py-1.5 text-left">
                                    Istilah
                                  </th>
                                  <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                                    Definisi
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.glosarium.map(
                                  (g, idx) => (
                                    <tr key={idx}>
                                      <td className="border border-slate-300 px-2.5 py-1.5 font-semibold align-top">
                                        {g.istilah}
                                      </td>
                                      <td className="border border-slate-300 px-2.5 py-1.5 align-top">
                                        {g.definisi}
                                      </td>
                                    </tr>
                                  ),
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}
                        <div>
                          <p className="font-bold text-slate-900 mb-1">Daftar Pustaka</p>
                          <ol className="list-decimal pl-5 space-y-0.5">
                            {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.daftarPustaka.map(
                              (dp, idx) => (
                                <li key={idx}>{dp}</li>
                              ),
                            )}
                          </ol>
                        </div>
                      </div>
                    </section>

                    {/* 4. BLOK PENGESAHAN / TANDA TANGAN SEJAJAR KIRI-KANAN */}
                    <section className="pt-6 border-t border-slate-200 break-inside-avoid">
                      <table className="w-full text-xs sm:text-[13px]">
                        <tbody>
                          <tr>
                            <td className="w-1/2 align-top pr-4">
                              <p>Mengetahui,</p>
                              <p>Kepala {generatedModul.identitas.sekolah}</p>
                              <div className="h-16" />
                              <p className="font-bold underline">
                                {generatedModul.identitas.namaKepsek || '[Nama Kepala Sekolah]'}
                              </p>
                              <p>NIP. {generatedModul.identitas.nipKepsek || '-'}</p>
                            </td>
                            <td className="w-1/2 align-top pl-4">
                              <p>
                                {generatedModul.identitas.tglBuat ||
                                  '[Tempat, Tanggal Pengesahan]'}
                              </p>
                              <p>Guru Mata Pelajaran</p>
                              <div className="h-16" />
                              <p className="font-bold underline">
                                {generatedModul.identitas.namaGuru || '[Nama Guru Mapel]'}
                              </p>
                              <p>NIP. {generatedModul.identitas.nipGuru || '-'}</p>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </section>
                  </article>
                </div>
              )}
            </div>
          </div>
        ) : subTab === 'archive' ? (
          /* TAB ARSIP MODUL & BANK TP */
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between shadow-2xs">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={archiveSearch}
                  onChange={(e) => setArchiveSearch(e.target.value)}
                  placeholder="Cari arsip berdasarkan topik, tujuan pembelajaran, mapel, atau guru..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <select
                value={archiveSubjectFilter}
                onChange={(e) => setArchiveSubjectFilter(e.target.value)}
                className="min-h-[40px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="ALL">Semua Mata Pelajaran</option>
                {db.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.nama}
                  </option>
                ))}
              </select>
            </div>

            {modulesList.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                <Archive className="w-10 h-10 text-slate-400 mx-auto" />
                <h2 className="font-display text-base font-bold text-slate-800">
                  Belum Ada Arsip Modul Ajar Tersimpan
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                  Buat Modul Ajar melalui tab Membuat Modul lalu klik Simpan ke Arsip untuk
                  menyimpannya ke cloud sekolah.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {modulesList.map((mod) => (
                  <article
                    key={mod.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xs"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-semibold border border-blue-200">
                          Kelas {mod.tingkat} · {mod.semester}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                          {mod.subjectNama}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 font-medium">
                          {mod.modelPembelajaran}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900 leading-snug">
                        {mod.topikMateri}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-3">
                        {mod.tujuanPembelajaran}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>
                          Penyusun: <strong className="text-slate-700">{mod.guruNama}</strong>
                        </span>
                        <span>{mod.alokasiJp}</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintPreviewModule(mod)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Pratinjau</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => exportModulAjarPDF(mod, db.config)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => exportModulAjarWord(mod, db.config)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Word</span>
                          </button>
                        </div>

                        {canModifyModule(mod) && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(mod)}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            aria-label="Hapus modul ajar"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-4 sm:px-6 py-4 bg-slate-50 border-b border-slate-200">
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Bank TP &amp; Materi Fase D ({allBankTpOptions.length} entri)
                </h2>
                <p className="text-xs text-slate-500">
                  Entri TP yang tersinkron dari Modul Ajar &amp; Jurnal Mengajar.
                </p>
              </div>
              {allBankTpOptions.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Belum ada data di Bank TP Fase D.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                  {allBankTpOptions.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-semibold text-blue-800">
                            Kls {item.tingkat} · {item.subjectNama}
                          </span>
                          {item.kodeTp && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px]">
                              {item.kodeTp}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.materi}
                        </p>
                        <p className="text-xs text-slate-600 line-clamp-2">{item.tp}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const matched = matchMapelOptionFromSubjectName(item.subjectNama);
                            const semStr = `Fase D / Kelas ${item.tingkat} / Semester ${item.semester}`;
                            setMapel(matched);
                            setKelasSem(semStr);
                            setMateriSelect('CUSTOM');
                            setMateriCustom(item.materi);
                            setAutoAiTp(false);
                            setTpText(`1. ${item.tp}`);
                            setSubTab('generator');
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Pakai di Generator
                        </button>
                        {item.source !== 'modul_ajar' && !item.id.startsWith('cloud-') && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = removeBankTpItemFromStorage(item.id);
                              setBankTpLocal(next);
                              onNotify('success', 'Entri Bank TP Fase D dihapus.');
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            aria-label="Hapus item Bank TP"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          <CpTpManagerPanel
            db={db}
            currentUser={currentUser}
            selectedSubjectId={selectedSubjectId}
            onChangeSubject={onChangeSubject}
            onSaveSubjectCurriculum={onSaveSubjectCurriculum}
            onUseTpInModule={(entry, subjectId) => {
              const subjectNama =
                db.subjects.find((s) => s.id === subjectId)?.nama ?? '';
              const matched = matchMapelOptionFromSubjectName(subjectNama);
              const semStr = `Fase D / Kelas ${entry.tingkat} / Semester ${entry.semester}`;
              setMapel(matched);
              setKelasSem(semStr);
              setMateriSelect('CUSTOM');
              setMateriCustom(entry.materi);
              setAutoAiTp(false);
              setTpText(`1. ${entry.tp}`);
              setSubTab('generator');
              onNotify('info', `TP "${entry.materi}" dimuat ke form Membuat Modul.`);
            }}
            onNotify={onNotify}
          />
        )}
      </div>

      {/* Print-only view untuk Cetak PDF Modul Ajar Lengkap dari Gemini AI */}
      {generatedModul && !printPreviewModule && (
        <div className="hidden print:block text-black text-xs leading-relaxed space-y-4">
          <div className="text-center border-b-2 border-black pb-2">
            <h1 className="text-sm font-bold uppercase">MODUL AJAR KURIKULUM MERDEKA</h1>
            <h2 className="text-sm font-bold uppercase">{generatedModul.identitas.sekolah}</h2>
            <p className="text-[11px]">
              {generatedModul.identitas.mapel} · {generatedModul.identitas.kelasSem} ·{' '}
              {generatedModul.identitas.materi}
            </p>
          </div>

          <h3 className="font-bold bg-slate-100 border border-black px-2 py-1">
            1. INFORMASI UMUM
          </h3>
          <table className="w-full border-collapse text-[11px]">
            <tbody>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold w-44">
                  Satuan Pendidikan
                </td>
                <td className="border border-black px-2 py-1">
                  {generatedModul.identitas.sekolah}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Nama Penyusun</td>
                <td className="border border-black px-2 py-1">
                  {generatedModul.identitas.namaGuru} (NIP.{' '}
                  {generatedModul.identitas.nipGuru || '-'})
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">
                  Mapel / Kelas / Materi
                </td>
                <td className="border border-black px-2 py-1">
                  {generatedModul.identitas.mapel} · {generatedModul.identitas.kelasSem} ·{' '}
                  {generatedModul.identitas.materi}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">
                  Alokasi &amp; Model
                </td>
                <td className="border border-black px-2 py-1">
                  {generatedModul.identitas.jmlPertemuan} Pertemuan (
                  {generatedModul.identitas.jpPertemuan}) · {generatedModul.identitas.metode}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Kompetensi Awal</td>
                <td className="border border-black px-2 py-1 whitespace-pre-line">
                  {generatedModul.informasiUmum.kompetensiAwal || '-'}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">
                  Dimensi Profil Lulusan
                </td>
                <td className="border border-black px-2 py-1 whitespace-pre-line">
                  {generatedModul.informasiUmum.dimensiProfilLulusan
                    .map((d) => `• ${d.dimensi}: ${d.indikator}`)
                    .join('\n')}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">
                  Sarana &amp; Prasarana
                </td>
                <td className="border border-black px-2 py-1 whitespace-pre-line">
                  {generatedModul.informasiUmum.saranaPrasarana || '-'}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">
                  Target Siswa &amp; Diferensiasi
                </td>
                <td className="border border-black px-2 py-1 whitespace-pre-line">
                  {generatedModul.informasiUmum.targetPesertaDidik || '-'}
                </td>
              </tr>
            </tbody>
          </table>

          <h3 className="font-bold bg-slate-100 border border-black px-2 py-1">
            2. KOMPONEN INTI
          </h3>
          <div className="border border-black p-2.5 text-[11px] space-y-2">
            <div>
              <strong>Tujuan Pembelajaran:</strong>
              {generatedModul.komponenInti.tujuanPembelajaran.map((t, i) => (
                <div key={i}>
                  {i + 1}. {t}
                </div>
              ))}
            </div>
            <div>
              <strong>KKTP:</strong>
              {generatedModul.komponenInti.kktp.map((k, i) => (
                <div key={i}>
                  {i + 1}. {k}
                </div>
              ))}
            </div>
            <p className="whitespace-pre-line">
              <strong>Pemahaman Bermakna:</strong>{' '}
              {generatedModul.komponenInti.pemahamanBermakna}
            </p>
            <div>
              <strong>Pertanyaan Pemantik:</strong>
              {generatedModul.komponenInti.pertanyaanPemantik.map((q, i) => (
                <div key={i}>
                  {i + 1}. {q}
                </div>
              ))}
            </div>
            {generatedModul.komponenInti.pertemuan.map((pt) => (
              <div key={pt.pertemuanKe} className="border-t border-slate-400 pt-1.5 space-y-1">
                <p className="font-bold">
                  Pertemuan Ke-{pt.pertemuanKe} ({pt.alokasiWaktu})
                </p>
                <p className="whitespace-pre-line">
                  <strong>Pendahuluan:</strong> {pt.pendahuluan}
                </p>
                <p className="whitespace-pre-line">
                  <strong>Kegiatan Inti ({generatedModul.identitas.metode}):</strong>{' '}
                  {pt.kegiatanInti}
                </p>
                <p className="whitespace-pre-line">
                  <strong>Penutup:</strong> {pt.penutup}
                </p>
              </div>
            ))}
            <p className="whitespace-pre-line">
              <strong>Refleksi Peserta Didik:</strong>{' '}
              {generatedModul.komponenInti.refleksiPesertaDidik}
            </p>
            <p className="whitespace-pre-line">
              <strong>Refleksi Pendidik:</strong> {generatedModul.komponenInti.refleksiPendidik}
            </p>
          </div>

          <h3 className="font-bold bg-slate-100 border border-black px-2 py-1">
            3. LAMPIRAN LENGKAP
          </h3>
          <div className="border border-black p-2.5 text-[11px] space-y-2">
            <p className="whitespace-pre-line">
              <strong>Lampiran 1 — Bahan Bacaan:</strong>
              {'\n'}
              {generatedModul.lampiran.lampiran1BahanBacaan}
            </p>
            <div className="border-t border-slate-400 pt-1.5 space-y-1">
              <p className="font-bold">
                Lampiran 2 — LKPD: {generatedModul.lampiran.lampiran2Lkpd.judul}
              </p>
              <p>Nama: ......................................... Kelas: ...... Kelompok: ......</p>
              <p className="whitespace-pre-line">
                <strong>Petunjuk:</strong> {generatedModul.lampiran.lampiran2Lkpd.petunjuk}
              </p>
              {generatedModul.lampiran.lampiran2Lkpd.daftarSoal.map((s) => (
                <p key={s.nomor} className="whitespace-pre-line">
                  {s.nomor}. {s.pertanyaan} [{s.levelKognitif}]
                </p>
              ))}
              <p className="font-bold pt-1">Kunci Jawaban / Pembahasan:</p>
              {generatedModul.lampiran.lampiran2Lkpd.daftarSoal.map((s) => (
                <p key={s.nomor} className="whitespace-pre-line">
                  {s.nomor}. [{s.levelKognitif}] {s.kunciJawaban}
                </p>
              ))}
            </div>
            <div className="border-t border-slate-400 pt-1.5 space-y-1">
              <p className="font-bold">Lampiran 3 — Asesmen &amp; Rubrik Penilaian</p>
              <p className="whitespace-pre-line">
                <strong>Diagnostik:</strong>{' '}
                {generatedModul.lampiran.lampiran3Asesmen.asesmenDiagnostik}
              </p>
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr>
                    <th className="border border-black px-1.5 py-1 text-left">Aspek DPL</th>
                    <th className="border border-black px-1.5 py-1 text-left">Skor 4</th>
                    <th className="border border-black px-1.5 py-1 text-left">Skor 3</th>
                    <th className="border border-black px-1.5 py-1 text-left">Skor 2</th>
                    <th className="border border-black px-1.5 py-1 text-left">Skor 1</th>
                  </tr>
                </thead>
                <tbody>
                  {generatedModul.lampiran.lampiran3Asesmen.asesmenFormatifRubrik.map((r, i) => (
                    <tr key={i}>
                      <td className="border border-black px-1.5 py-1 font-semibold">
                        {r.aspekDpl}
                      </td>
                      <td className="border border-black px-1.5 py-1">{r.skor4SangatBaik}</td>
                      <td className="border border-black px-1.5 py-1">{r.skor3Baik}</td>
                      <td className="border border-black px-1.5 py-1">{r.skor2Cukup}</td>
                      <td className="border border-black px-1.5 py-1">{r.skor1PerluBimbingan}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="whitespace-pre-line">
                <strong>Sumatif &amp; Penskoran:</strong>{' '}
                {generatedModul.lampiran.lampiran3Asesmen.asesmenSumatifPenskoran}
              </p>
            </div>
            <div className="border-t border-slate-400 pt-1.5 space-y-1">
              <p className="whitespace-pre-line">
                <strong>Lampiran 4 — Pengayaan:</strong>{' '}
                {generatedModul.lampiran.lampiran4PengayaanRemedial.pengayaan}
              </p>
              <p className="whitespace-pre-line">
                <strong>Lampiran 4 — Remedial:</strong>{' '}
                {generatedModul.lampiran.lampiran4PengayaanRemedial.remedial}
              </p>
            </div>
            <div className="border-t border-slate-400 pt-1.5 space-y-1">
              <p>
                <strong>Lampiran 5 — Glosarium &amp; Daftar Pustaka</strong>
              </p>
              {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.glosarium.map((g, i) => (
                <div key={i}>
                  • <strong>{g.istilah}:</strong> {g.definisi}
                </div>
              ))}
              {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.daftarPustaka.map(
                (dp, i) => (
                  <div key={i}>
                    {i + 1}. {dp}
                  </div>
                ),
              )}
            </div>
          </div>

          <table className="w-full text-[11px] break-inside-avoid mt-6">
            <tbody>
              <tr>
                <td className="w-1/2 align-top">
                  <p>Mengetahui,</p>
                  <p>Kepala {generatedModul.identitas.sekolah}</p>
                  <div className="h-14" />
                  <p className="font-bold underline">{generatedModul.identitas.namaKepsek}</p>
                  <p>NIP. {generatedModul.identitas.nipKepsek || '-'}</p>
                </td>
                <td className="w-1/2 align-top">
                  <p>{generatedModul.identitas.tglBuat}</p>
                  <p>Guru Mata Pelajaran</p>
                  <div className="h-14" />
                  <p className="font-bold underline">{generatedModul.identitas.namaGuru}</p>
                  <p>NIP. {generatedModul.identitas.nipGuru || '-'}</p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Pratinjau Arsip Lama */}
      <PrintPreviewModal
        open={Boolean(printPreviewModule)}
        onClose={() => setPrintPreviewModule(null)}
        title={`Pratinjau Modul Ajar: ${printPreviewModule?.topikMateri ?? ''}`}
        paperOrientation="portrait"
        onPrintNow={() => window.print()}
        onDownloadPdf={
          printPreviewModule
            ? () => exportModulAjarPDF(printPreviewModule, db.config)
            : undefined
        }
      >
        {printPreviewModule && (
          <div className="space-y-4 text-slate-900 text-xs leading-relaxed">
            <div className="text-center border-b-2 border-black pb-3">
              <h1 className="text-base font-bold uppercase tracking-wide">
                MODUL AJAR KURIKULUM MERDEKA ({printPreviewModule.fase.toUpperCase()})
              </h1>
              <h2 className="text-sm font-bold uppercase mt-0.5">{db.config.namaSekolah}</h2>
              <p className="text-[11px] text-slate-600">
                Kelas {printPreviewModule.tingkat} · Semester {printPreviewModule.semester} · TA{' '}
                {printPreviewModule.tahunAjaran}
              </p>
            </div>
            <p className="whitespace-pre-line">
              <strong>Topik:</strong> {printPreviewModule.topikMateri}
            </p>
            <p className="whitespace-pre-line">
              <strong>Tujuan Pembelajaran:</strong> {printPreviewModule.tujuanPembelajaran}
            </p>
            <p className="whitespace-pre-line">
              <strong>Pendahuluan:</strong> {printPreviewModule.kegiatanPendahuluan}
            </p>
            <p className="whitespace-pre-line">
              <strong>Kegiatan Inti:</strong> {printPreviewModule.kegiatanInti}
            </p>
            <p className="whitespace-pre-line">
              <strong>Penutup:</strong> {printPreviewModule.kegiatanPenutup}
            </p>
            <div className="grid grid-cols-2 gap-8 pt-6 text-[11px] break-inside-avoid">
              <div>
                <p>Mengetahui,</p>
                <p>Kepala Sekolah</p>
                <div className="h-14" />
                <p className="font-bold underline">{db.config.kepalaSekolah || '-'}</p>
                <p>{formatNipLabel(db.config.nipKepalaSekolah)}</p>
              </div>
              <div>
                <p>
                  {db.config.kota ? `${db.config.kota}, ` : ''}
                  {formatPrintDateDMY()}
                </p>
                <p>Guru Mata Pelajaran</p>
                <div className="h-14" />
                <p className="font-bold underline">{printPreviewModule.guruNama || '-'}</p>
                <p>{formatNipLabel(printPreviewModule.guruNip)}</p>
              </div>
            </div>
          </div>
        )}
      </PrintPreviewModal>

      <ConfirmDialog
        open={confirmClearHistory}
        title="Hapus Riwayat Biodata?"
        message="Semua biodata dan riwayat saran ketik yang tersimpan otomatis di browser untuk generator Modul Ajar akan dihapus."
        confirmLabel="Ya, Hapus Riwayat"
        danger
        onCancel={() => setConfirmClearHistory(false)}
        onConfirm={handleClearSavedBiodata}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Arsip Modul Ajar?"
        message={`Modul Ajar "${deleteTarget?.topikMateri ?? ''}" akan dihapus dari arsip sekolah di cloud.`}
        confirmLabel="Ya, Hapus Modul"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const targetId = deleteTarget.id;
          setDeleteTarget(null);
          await onDeleteModule(targetId);
        }}
      />
    </>
  );
}
