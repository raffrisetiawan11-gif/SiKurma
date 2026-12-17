import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ClipboardCopy,
  ClipboardList,
  ExternalLink,
  FileDown,
  FileText,
  Loader2,
  Printer,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { DatabaseState, UserAccount } from '../types/curriculum.ts';
import { generateExamPackageAi } from '../utils/aiClient.ts';
import { formatPrintDateDMY } from '../utils/calculations.ts';
import {
  KELAS_SEM_OPTIONS,
  MAPEL_OPTIONS,
  getMateriOptionsFor,
  getTpOptionsFor,
  matchMapelOptionFromSubjectName,
  parseKelasSemKey,
} from '../utils/modulCurriculumData.ts';
import {
  BENTUK_SOAL_UJIAN_OPTIONS,
  JENIS_SOAL_OPTIONS,
  LEVEL_KOGNITIF_SOAL_OPTIONS,
  PERUNTUKAN_SOAL_OPTIONS,
  TINGKAT_KESUKARAN_OPTIONS,
  buildSoalPromptFromSpec,
  type GeneratedExamPackage,
  type PeruntukanSoal,
  type SoalGeneratorFormInput,
} from '../utils/soalCurriculumData.ts';
import {
  buildKartuSoalList,
  exportExamPackageDocx,
  exportExamPackagePdf,
  exportSoalPromptPdf,
} from '../utils/soalExport.ts';
import { inferUserNip } from '../utils/teacherDirectory.ts';
import { KopSuratHeader } from './KopSuratHeader.tsx';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { ConfirmDialog } from './UiPrimitives.tsx';

interface BankSoalViewProps {
  db: DatabaseState;
  currentUser: UserAccount;
  selectedSubjectId: string;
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
const SAVED_EXAM_HISTORY_KEY = 'sikurma_savedExamPackages_v1';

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

function readSavedExamsFromStorage(): GeneratedExamPackage[] {
  try {
    const raw = localStorage.getItem(SAVED_EXAM_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as GeneratedExamPackage[]) : [];
  } catch {
    return [];
  }
}

function writeSavedExamsToStorage(items: GeneratedExamPackage[]): void {
  try {
    localStorage.setItem(SAVED_EXAM_HISTORY_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

export function BankSoalView({
  db,
  currentUser,
  selectedSubjectId,
  onNotify,
}: BankSoalViewProps) {
  const [subTab, setSubTab] = useState<'generator' | 'history'>('generator');
  const [resultTab, setResultTab] = useState<'soal' | 'kisi' | 'kartu' | 'kunci' | 'rubrik'>('soal');
  const [printPreviewMode, setPrintPreviewMode] = useState<'student' | 'teacher' | null>(null);
  const [showQuestionBadgesOnScreen, setShowQuestionBadgesOnScreen] = useState<boolean>(false);

  // === Biodata Auto-Save & History ===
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

  // === Mapel, Kelas/Sem, Peruntukan, Materi & TP ===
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
  const [peruntukan, setPeruntukan] = useState<PeruntukanSoal>('UH');
  const [alokasiWaktu, setAlokasiWaktu] = useState<string>('40 menit');

  const materiOptions = useMemo(
    () => getMateriOptionsFor(mapel, kelasSem),
    [mapel, kelasSem],
  );
  const [selectedMateriList, setSelectedMateriList] = useState<string[]>(() =>
    materiOptions.length > 0 ? [materiOptions[0]] : [],
  );
  const [useCustomMateri, setUseCustomMateri] = useState<boolean>(false);
  const [customMateriInput, setCustomMateriInput] = useState<string>('');
  const customMateriRef = useRef<HTMLInputElement | null>(null);

  const effectiveMateriList = useMemo(() => {
    const list = [...selectedMateriList];
    if (useCustomMateri && customMateriInput.trim()) {
      list.push(customMateriInput.trim());
    }
    return list;
  }, [selectedMateriList, useCustomMateri, customMateriInput]);

  // Gabungan TP dari seluruh Bab terpilih
  const availableTpOptions = useMemo(() => {
    const collected: string[] = [];
    for (const topic of selectedMateriList) {
      const tps = getTpOptionsFor(mapel, kelasSem, topic, '');
      for (const tp of tps) {
        if (!collected.includes(tp)) collected.push(tp);
      }
    }
    if (useCustomMateri && customMateriInput.trim()) {
      const customTps = getTpOptionsFor(mapel, kelasSem, 'CUSTOM', customMateriInput);
      for (const tp of customTps) {
        if (!collected.includes(tp)) collected.push(tp);
      }
    }
    return collected;
  }, [mapel, kelasSem, selectedMateriList, useCustomMateri, customMateriInput]);

  const [checkedTpList, setCheckedTpList] = useState<string[]>(() =>
    availableTpOptions.slice(0, 2),
  );
  const [autoAiTp, setAutoAiTp] = useState<boolean>(false);
  const [tpText, setTpText] = useState<string>(() =>
    availableTpOptions
      .slice(0, 2)
      .map((item, idx) => `${idx + 1}. ${item}`)
      .join('\n'),
  );

  // === Spesifikasi Soal ===
  const [jenisSoal, setJenisSoal] = useState<string>(JENIS_SOAL_OPTIONS[0].value);
  const [bentukSoal, setBentukSoal] = useState<string>(BENTUK_SOAL_UJIAN_OPTIONS[0].value);
  const [komposisiBentuk, setKomposisiBentuk] = useState<string>('');
  const [jumlahSoal, setJumlahSoal] = useState<number>(10);
  const [tingkatKesukaran, setTingkatKesukaran] = useState<string>(
    TINGKAT_KESUKARAN_OPTIONS[0].value,
  );
  const [levelKognitif, setLevelKognitif] = useState<string>(LEVEL_KOGNITIF_SOAL_OPTIONS[0].value);
  const [sertakanStimulus, setSertakanStimulus] = useState<boolean>(true);
  const [catatanKhusus, setCatatanKhusus] = useState<string>('');

  // === Prompt & Direct AI State ===
  const [outputPrompt, setOutputPrompt] = useState<string>('');
  const [generatingAi, setGeneratingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [generatedExam, setGeneratedExam] = useState<GeneratedExamPackage | null>(null);
  const [savedExams, setSavedExams] = useState<GeneratedExamPackage[]>(() =>
    readSavedExamsFromStorage(),
  );
  const [savedCurrentId, setSavedCurrentId] = useState<string | null>(null);

  const outputTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const outputCardRef = useRef<HTMLDivElement | null>(null);
  const aiResultRef = useRef<HTMLDivElement | null>(null);

  const updateBiodataField = (field: BiodataFieldKey, value: string) => {
    setBiodata((prev) => {
      const next = { ...prev, [field]: value };
      try {
        localStorage.setItem(LAST_BIODATA_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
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
      // Ignore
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
    onNotify('info', 'Semua biodata dan riwayat saran ketik yang tersimpan telah dihapus.');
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

  const syncTpSelectionFromTopics = (
    nextMapel: string,
    nextKelasSem: string,
    nextTopics: string[],
    customTopic: string,
    isCustom: boolean,
  ) => {
    const collected: string[] = [];
    for (const t of nextTopics) {
      for (const tp of getTpOptionsFor(nextMapel, nextKelasSem, t, '')) {
        if (!collected.includes(tp)) collected.push(tp);
      }
    }
    if (isCustom && customTopic.trim()) {
      for (const tp of getTpOptionsFor(nextMapel, nextKelasSem, 'CUSTOM', customTopic)) {
        if (!collected.includes(tp)) collected.push(tp);
      }
    }
    const defaultChecked = collected.slice(0, Math.min(4, collected.length));
    setCheckedTpList(defaultChecked);
    if (!autoAiTp) {
      setTpText(defaultChecked.map((t, i) => `${i + 1}. ${t}`).join('\n'));
    }
  };

  const handleMapelOrKelasChange = (nextMapel: string, nextKelasSem: string) => {
    setMapel(nextMapel);
    setKelasSem(nextKelasSem);
    const nextOptions = getMateriOptionsFor(nextMapel, nextKelasSem);
    const initialTopics =
      peruntukan === 'UH' ? nextOptions.slice(0, 1) : nextOptions.slice(0, nextOptions.length);
    setSelectedMateriList(initialTopics);
    setUseCustomMateri(nextOptions.length === 0);
    syncTpSelectionFromTopics(
      nextMapel,
      nextKelasSem,
      initialTopics,
      customMateriInput,
      nextOptions.length === 0,
    );
  };

  const handleSelectPeruntukan = (target: PeruntukanSoal) => {
    setPeruntukan(target);
    const spec = PERUNTUKAN_SOAL_OPTIONS.find((p) => p.value === target);
    if (spec) {
      setAlokasiWaktu(spec.defaultWaktu);
      setJumlahSoal(spec.defaultJumlah);
    }
    if (target === 'Latihan TKA') {
      setJenisSoal(JENIS_SOAL_OPTIONS[1].value);
      setTingkatKesukaran(TINGKAT_KESUKARAN_OPTIONS[1].value);
      setLevelKognitif(LEVEL_KOGNITIF_SOAL_OPTIONS[3].value);
      setSertakanStimulus(true);
    }
    if (target !== 'UH' && materiOptions.length > 1 && selectedMateriList.length <= 1) {
      setSelectedMateriList(materiOptions);
      syncTpSelectionFromTopics(
        mapel,
        kelasSem,
        materiOptions,
        customMateriInput,
        useCustomMateri,
      );
    }
  };

  const handleToggleMateri = (topic: string) => {
    setSelectedMateriList((prev) => {
      const exists = prev.includes(topic);
      const next = exists ? prev.filter((item) => item !== topic) : [...prev, topic];
      const ordered = materiOptions.filter((opt) => next.includes(opt));
      syncTpSelectionFromTopics(mapel, kelasSem, ordered, customMateriInput, useCustomMateri);
      return ordered;
    });
  };

  const handleSelectAllMateri = () => {
    setSelectedMateriList(materiOptions);
    syncTpSelectionFromTopics(mapel, kelasSem, materiOptions, customMateriInput, useCustomMateri);
  };

  const handleToggleTpCheckbox = (tpItem: string) => {
    if (autoAiTp) return;
    setCheckedTpList((prev) => {
      const next = prev.includes(tpItem)
        ? prev.filter((item) => item !== tpItem)
        : [...prev, tpItem];
      const ordered = availableTpOptions.filter((opt) => next.includes(opt));
      setTpText(ordered.map((t, idx) => `${idx + 1}. ${t}`).join('\n'));
      return ordered;
    });
  };

  const handleToggleAutoAiTp = (checked: boolean) => {
    setAutoAiTp(checked);
    if (!checked) {
      const ordered = availableTpOptions.filter((opt) => checkedTpList.includes(opt));
      setTpText(ordered.map((t, idx) => `${idx + 1}. ${t}`).join('\n'));
    }
  };

  useEffect(() => {
    if (!useCustomMateri) return;
    syncTpSelectionFromTopics(mapel, kelasSem, selectedMateriList, customMateriInput, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customMateriInput, useCustomMateri]);

  const currentFormInput: SoalGeneratorFormInput = useMemo(() => {
    return {
      sekolah: biodata.sekolah,
      tglBuat: biodata.tglBuat,
      namaKepsek: biodata.namaKepsek,
      nipKepsek: biodata.nipKepsek,
      namaGuru: biodata.namaGuru,
      nipGuru: biodata.nipGuru,
      mapel,
      kelasSem,
      tahunAjaran: db.config.tahunAjaran || '2026/2027',
      peruntukan,
      alokasiWaktu: alokasiWaktu.trim() || '60 menit',
      materiList: effectiveMateriList,
      autoAiTp,
      tpInput: autoAiTp ? '' : tpText,
      jenisSoal,
      bentukSoal,
      komposisiBentuk: komposisiBentuk.trim(),
      jumlahSoal: Math.max(1, Math.min(40, Number(jumlahSoal) || 10)),
      tingkatKesukaran,
      levelKognitif,
      sertakanStimulus,
      catatanKhusus: catatanKhusus.trim(),
    };
  }, [
    biodata,
    mapel,
    kelasSem,
    db.config.tahunAjaran,
    peruntukan,
    alokasiWaktu,
    effectiveMateriList,
    autoAiTp,
    tpText,
    jenisSoal,
    bentukSoal,
    komposisiBentuk,
    jumlahSoal,
    tingkatKesukaran,
    levelKognitif,
    sertakanStimulus,
    catatanKhusus,
  ]);

  const validateBeforeGenerate = (): boolean => {
    if (effectiveMateriList.length === 0) {
      onNotify('error', 'Pilih minimal satu Materi / Bab atau ketik Materi Manual terlebih dahulu.');
      if (useCustomMateri) customMateriRef.current?.focus();
      return false;
    }
    return true;
  };

  const handleGeneratePrompt = () => {
    if (!validateBeforeGenerate()) return;
    commitBiodataHistory(biodata);
    const prompt = buildSoalPromptFromSpec(currentFormInput);
    setOutputPrompt(prompt);
    onNotify('success', 'Prompt Pembuatan Soal, Kisi-Kisi & Rubrik berhasil dibuat.');
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setTimeout(() => {
        outputCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  };

  const handleCopyPrompt = async () => {
    if (!outputPrompt.trim()) {
      onNotify('error', "Silakan klik tombol 'Generate Prompt Soal' terlebih dahulu.");
      return;
    }
    if (outputTextareaRef.current) {
      outputTextareaRef.current.select();
      outputTextareaRef.current.setSelectionRange(0, 99999);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(outputPrompt);
      } else {
        document.execCommand('copy');
      }
      onNotify('success', 'Prompt berhasil disalin! Silakan tempel (Paste) di Gemini AI.');
    } catch {
      onNotify('error', 'Gagal menyalin prompt ke clipboard.');
    }
  };

  const handleDownloadPromptPdf = () => {
    if (!outputPrompt.trim()) {
      onNotify('error', "Silakan klik tombol 'Generate Prompt Soal' terlebih dahulu.");
      return;
    }
    try {
      exportSoalPromptPdf(outputPrompt, mapel, kelasSem, peruntukan);
      onNotify('success', 'File PDF prompt soal berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat file PDF prompt.');
    }
  };

  const handleOpenGeminiLink = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    let textToCopy = outputPrompt.trim();
    if (!textToCopy) {
      if (!validateBeforeGenerate()) {
        e.preventDefault();
        return;
      }
      commitBiodataHistory(biodata);
      textToCopy = buildSoalPromptFromSpec(currentFormInput);
      setOutputPrompt(textToCopy);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else if (outputTextareaRef.current) {
        outputTextareaRef.current.select();
        outputTextareaRef.current.setSelectionRange(0, 99999);
        document.execCommand('copy');
      }
      onNotify(
        'success',
        'Prompt soal sudah disalin otomatis! Tempel (Paste / Ctrl+V) di halaman Gemini AI yang terbuka.',
      );
    } catch {
      onNotify(
        'info',
        'Halaman Gemini AI dibuka. Jika belum tersalin otomatis, klik Salin Prompt terlebih dahulu.',
      );
    }
  };

  const handleProcessWithAppGeminiAi = async () => {
    if (!validateBeforeGenerate()) return;
    commitBiodataHistory(biodata);
    if (!outputPrompt.trim()) {
      setOutputPrompt(buildSoalPromptFromSpec(currentFormInput));
    }

    setAiError(null);
    setGeneratingAi(true);
    try {
      const pkg = await generateExamPackageAi(currentFormInput);
      const stamped: GeneratedExamPackage = {
        ...pkg,
        id: `soal-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      setGeneratedExam(stamped);
      setSavedCurrentId(null);
      setResultTab('soal');
      onNotify(
        'success',
        `Lembar Soal Siswa (${stamped.daftarSoal.length} soal) & Perangkat Guru (Kisi-kisi, Kartu Soal, Kunci & Rubrik) siap dicetak!`,
      );
      setTimeout(() => {
        aiResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memproses paket soal via Gemini AI.';
      setAiError(msg);
      onNotify('error', msg);
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSaveToHistory = () => {
    if (!generatedExam) return;
    const id = generatedExam.id || `soal-${Date.now()}`;
    const entry: GeneratedExamPackage = {
      ...generatedExam,
      id,
      createdAt: generatedExam.createdAt || new Date().toISOString(),
    };
    const next = [entry, ...savedExams.filter((item) => item.id !== id)].slice(0, 20);
    setSavedExams(next);
    writeSavedExamsToStorage(next);
    setSavedCurrentId(id);
    onNotify('success', 'Paket soal, kisi-kisi, kunci & rubrik disimpan ke Riwayat Paket Soal.');
  };

  const handleDeleteSavedExam = (id?: string) => {
    if (!id) return;
    const next = savedExams.filter((item) => item.id !== id);
    setSavedExams(next);
    writeSavedExamsToStorage(next);
    onNotify('info', 'Paket soal dihapus dari riwayat browser.');
  };

  const currentKeyParts = parseKelasSemKey(kelasSem).split('_');

  const kartuSoalList = useMemo(
    () => (generatedExam ? buildKartuSoalList(generatedExam) : []),
    [generatedExam],
  );

  const handlePrintExamSheet = (mode: 'student' | 'teacher') => {
    if (!generatedExam) return;
    let didPrint = false;
    const onBeforePrint = () => {
      didPrint = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });
    window.print();
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!didPrint) {
        exportExamPackagePdf(generatedExam, { exportMode: mode, config: db.config });
        onNotify(
          'info',
          `Dialog cetak browser tidak tersedia di mode ini. ${
            mode === 'student' ? 'Lembar Soal Siswa' : 'Perangkat Guru'
          } otomatis diunduh sebagai PDF.`,
        );
      }
    }, 350);
  };

  const renderStudentSheetContent = (pkg: GeneratedExamPackage) => (
    <div className="bg-white text-slate-900 space-y-4">
      <KopSuratHeader config={db.config} />

      <div className="text-center space-y-0.5">
        <h2 className="text-base sm:text-lg font-bold uppercase tracking-tight text-slate-950">
          {pkg.judulUjian || `${pkg.identitas.peruntukan} — ${pkg.identitas.mapel}`}
        </h2>
        <p className="text-xs text-slate-600">
          Tahun Ajaran {pkg.identitas.tahunAjaran} · {pkg.identitas.kelasSem} · Alokasi Waktu:{' '}
          {pkg.identitas.alokasiWaktu}
        </p>
      </div>

      {/* Kotak Identitas Siswa & Ujian */}
      <table className="w-full border-collapse border border-slate-400 text-xs">
        <tbody>
          <tr>
            <td className="border border-slate-400 px-3 py-1.5 w-1/2">
              <span className="font-semibold">Mata Pelajaran:</span> {pkg.identitas.mapel}
            </td>
            <td className="border border-slate-400 px-3 py-1.5 w-1/2">
              <span className="font-semibold">Alokasi Waktu:</span> {pkg.identitas.alokasiWaktu}
            </td>
          </tr>
          <tr>
            <td className="border border-slate-400 px-3 py-1.5">
              <span className="font-semibold">Kelas / Semester:</span> {pkg.identitas.kelasSem}
            </td>
            <td className="border border-slate-400 px-3 py-1.5">
              <span className="font-semibold">Hari / Tanggal:</span> ..........................................
            </td>
          </tr>
          <tr>
            <td className="border border-slate-400 px-3 py-1.5">
              <span className="font-semibold">Nama Siswa:</span> ..............................................
            </td>
            <td className="border border-slate-400 px-3 py-1.5">
              <span className="font-semibold">No. Absen / Kelas:</span> ......... / ...................
            </td>
          </tr>
        </tbody>
      </table>

      {/* Petunjuk Umum */}
      {pkg.petunjukUmum.length > 0 && (
        <div className="border border-slate-300 rounded-lg px-3.5 py-2.5 bg-slate-50/70 text-xs">
          <p className="font-bold text-slate-900 mb-1">Petunjuk Umum Pengerjaan:</p>
          <ol className="list-decimal pl-4 space-y-0.5 text-slate-800">
            {pkg.petunjukUmum.map((p, idx) => (
              <li key={idx}>{p}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Naskah Soal Bersih Untuk Siswa */}
      <div className="pt-1 space-y-3.5">
        <div className="border-y border-slate-900 py-1 text-xs font-bold uppercase tracking-wider text-slate-950">
          Naskah Soal ({pkg.daftarSoal.length} Butir Soal)
        </div>

        {pkg.daftarSoal.map((s) => (
          <div key={s.nomor} className="space-y-1.5 break-inside-avoid">
            {s.stimulus && s.stimulus.trim() && (
              <div className="p-2.5 rounded border border-slate-300 bg-slate-50 text-xs italic text-slate-800 whitespace-pre-line">
                <strong className="not-italic text-slate-900">
                  Perhatikan stimulus untuk soal nomor {s.nomor}:{' '}
                </strong>
                {s.stimulus.trim()}
              </div>
            )}
            <p className="text-xs sm:text-sm text-slate-950 leading-relaxed whitespace-pre-line">
              <span className="font-semibold">{s.nomor}.</span> {s.pertanyaan}
            </p>
            {Array.isArray(s.pilihanGanda) && s.pilihanGanda.length > 0 && (
              <ul className="pl-5 space-y-0.5 text-xs sm:text-sm text-slate-900">
                {s.pilihanGanda.map((opt, idx) => (
                  <li key={idx} className="whitespace-pre-line">
                    {opt}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  const renderTeacherPackContent = (pkg: GeneratedExamPackage) => {
    const kartus = buildKartuSoalList(pkg);
    return (
      <div className="bg-white text-slate-900 space-y-6">
        {/* HALAMAN 1: KISI-KISI */}
        <section className="rapor-page-break space-y-4">
          <KopSuratHeader config={db.config} compact />
          <div className="text-center">
            <h2 className="text-sm sm:text-base font-bold uppercase text-slate-950">
              PERANGKAT PENILAIAN GURU — {pkg.judulUjian}
            </h2>
            <p className="text-xs text-slate-600">
              {pkg.identitas.mapel} · {pkg.identitas.kelasSem} · TA {pkg.identitas.tahunAjaran} ·
              Penyusun: {pkg.identitas.namaGuru}
            </p>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase bg-slate-100 border border-slate-400 px-3 py-1.5 mb-2">
              A. Kisi-Kisi Penulisan Soal ({pkg.kisiKisi.length} Butir)
            </h3>
            <table className="w-full border-collapse border border-slate-400 text-[11px]">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-slate-400 p-1.5 text-center w-8">No</th>
                  <th className="border border-slate-400 p-1.5 text-left">Materi / Bab</th>
                  <th className="border border-slate-400 p-1.5 text-left">Tujuan Pembelajaran</th>
                  <th className="border border-slate-400 p-1.5 text-left">Indikator Soal</th>
                  <th className="border border-slate-400 p-1.5 text-left">Bentuk</th>
                  <th className="border border-slate-400 p-1.5 text-center">Level</th>
                  <th className="border border-slate-400 p-1.5 text-center">Kesukaran</th>
                </tr>
              </thead>
              <tbody>
                {pkg.kisiKisi.map((k) => (
                  <tr key={k.nomorSoal}>
                    <td className="border border-slate-400 p-1.5 text-center font-bold align-top">
                      {k.nomorSoal}
                    </td>
                    <td className="border border-slate-400 p-1.5 align-top">{k.materi}</td>
                    <td className="border border-slate-400 p-1.5 align-top">{k.tp}</td>
                    <td className="border border-slate-400 p-1.5 align-top">{k.indikatorSoal}</td>
                    <td className="border border-slate-400 p-1.5 align-top">{k.bentukSoal}</td>
                    <td className="border border-slate-400 p-1.5 text-center font-semibold align-top">
                      {k.levelKognitif}
                    </td>
                    <td className="border border-slate-400 p-1.5 text-center align-top">
                      {k.tingkatKesukaran}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* HALAMAN 2: KARTU SOAL */}
        <section className="rapor-page-break space-y-3">
          <h3 className="text-xs font-bold uppercase bg-slate-100 border border-slate-400 px-3 py-1.5">
            B. Kartu Soal ({kartus.length} Butir Soal)
          </h3>
          <div className="space-y-3">
            {kartus.map((kartu) => (
              <table
                key={kartu.nomor}
                className="w-full border-collapse border border-slate-400 text-[11px] break-inside-avoid"
              >
                <tbody>
                  <tr className="bg-slate-100 font-bold">
                    <td colSpan={2} className="border border-slate-400 px-2.5 py-1">
                      KARTU SOAL NO. {kartu.nomor} · {pkg.identitas.peruntukan} ({pkg.identitas.mapel})
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 w-1/2">
                      <strong>Satuan Pendidikan:</strong> {pkg.identitas.sekolah}
                      <br />
                      <strong>Kelas / Semester:</strong> {pkg.identitas.kelasSem}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 w-1/2">
                      <strong>Bentuk Soal:</strong> {kartu.bentuk}
                      <br />
                      <strong>Level / Kesukaran:</strong> {kartu.levelKognitif} · {kartu.tingkatKesukaran}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold bg-slate-50 w-44">
                      Materi / Pokok Bahasan
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1">{kartu.materi}</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold bg-slate-50">
                      Tujuan Pembelajaran
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1">{kartu.tp}</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold bg-slate-50">
                      Indikator Soal
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1">{kartu.indikatorSoal}</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold bg-slate-50 align-top">
                      Rumusan Butir Soal
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 whitespace-pre-line">
                      {kartu.stimulus ? `[Stimulus] ${kartu.stimulus}\n\n` : ''}
                      {kartu.nomor}. {kartu.pertanyaan}
                      {Array.isArray(kartu.pilihanGanda) && kartu.pilihanGanda.length > 0
                        ? `\n${kartu.pilihanGanda.join('\n')}`
                        : ''}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold bg-emerald-50">
                      Kunci Jawaban &amp; Skor ({kartu.skorMaksimal})
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 bg-emerald-50/50 whitespace-pre-line">
                      <strong>{kartu.kunciJawaban}</strong>
                      {kartu.pembahasan ? `\nPembahasan: ${kartu.pembahasan}` : ''}
                    </td>
                  </tr>
                </tbody>
              </table>
            ))}
          </div>
        </section>

        {/* HALAMAN 3: KUNCI JAWABAN, RUBRIK & PENGESAHAN */}
        <section className="space-y-4">
          <h3 className="text-xs font-bold uppercase bg-slate-100 border border-slate-400 px-3 py-1.5">
            C. Kunci Jawaban, Pembahasan &amp; Rubrik Penilaian
          </h3>
          <table className="w-full border-collapse border border-slate-400 text-[11px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th className="border border-slate-400 p-1.5 w-8">No</th>
                <th className="border border-slate-400 p-1.5 w-32">Bentuk &amp; Level</th>
                <th className="border border-slate-400 p-1.5 w-40">Kunci Jawaban</th>
                <th className="border border-slate-400 p-1.5">Pembahasan</th>
                <th className="border border-slate-400 p-1.5 w-12 text-center">Skor</th>
              </tr>
            </thead>
            <tbody>
              {pkg.daftarSoal.map((s) => (
                <tr key={s.nomor}>
                  <td className="border border-slate-400 p-1.5 text-center font-bold align-top">
                    {s.nomor}
                  </td>
                  <td className="border border-slate-400 p-1.5 align-top">
                    {s.bentuk} ({s.levelKognitif})
                  </td>
                  <td className="border border-slate-400 p-1.5 font-semibold align-top whitespace-pre-line">
                    {s.kunciJawaban}
                  </td>
                  <td className="border border-slate-400 p-1.5 align-top whitespace-pre-line">
                    {s.pembahasan}
                  </td>
                  <td className="border border-slate-400 p-1.5 text-center font-bold align-top">
                    {s.skorMaksimal}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {pkg.rubrikPenilaian.pedomanPerBentuk.length > 0 && (
            <table className="w-full border-collapse border border-slate-400 text-[11px]">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-slate-400 p-1.5">Bentuk Soal</th>
                  <th className="border border-slate-400 p-1.5 text-center">Jumlah</th>
                  <th className="border border-slate-400 p-1.5">Skor/Butir</th>
                  <th className="border border-slate-400 p-1.5 text-center">Total Skor</th>
                  <th className="border border-slate-400 p-1.5">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {pkg.rubrikPenilaian.pedomanPerBentuk.map((r, idx) => (
                  <tr key={idx}>
                    <td className="border border-slate-400 p-1.5 font-semibold">{r.bentukSoal}</td>
                    <td className="border border-slate-400 p-1.5 text-center">{r.jumlahButir}</td>
                    <td className="border border-slate-400 p-1.5">{r.skorPerButir}</td>
                    <td className="border border-slate-400 p-1.5 text-center font-bold">
                      {r.totalSkor}
                    </td>
                    <td className="border border-slate-400 p-1.5">{r.keterangan}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {pkg.rubrikPenilaian.rubrikUraian.length > 0 && (
            <table className="w-full border-collapse border border-slate-400 text-[11px]">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-slate-400 p-1.5">Nomor / Kriteria</th>
                  <th className="border border-slate-400 p-1.5">Skor Penuh</th>
                  <th className="border border-slate-400 p-1.5">Skor Sebagian</th>
                  <th className="border border-slate-400 p-1.5">Skor Minimum</th>
                  <th className="border border-slate-400 p-1.5 text-center">Maks</th>
                </tr>
              </thead>
              <tbody>
                {pkg.rubrikPenilaian.rubrikUraian.map((r, idx) => (
                  <tr key={idx}>
                    <td className="border border-slate-400 p-1.5 font-semibold align-top">
                      {r.nomorAtauKriteria}
                    </td>
                    <td className="border border-slate-400 p-1.5 align-top">{r.skorPenuh}</td>
                    <td className="border border-slate-400 p-1.5 align-top">{r.skorSebagian}</td>
                    <td className="border border-slate-400 p-1.5 align-top">{r.skorMinim}</td>
                    <td className="border border-slate-400 p-1.5 text-center font-bold align-top">
                      {r.skorMaks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="text-xs border border-slate-300 p-2.5 rounded">
            <p className="font-bold">
              Total Skor Maksimal: {pkg.rubrikPenilaian.totalSkorMaksimal} |{' '}
              {pkg.rubrikPenilaian.rumusNilaiAkhir}
            </p>
            <p className="mt-1 text-slate-700">{pkg.rubrikPenilaian.kriteriaKetuntasan}</p>
          </div>

          <div className="grid grid-cols-2 gap-10 pt-4 text-xs">
            <div>
              <p>Mengetahui,</p>
              <p>Kepala {pkg.identitas.sekolah}</p>
              <div className="h-14" />
              <p className="font-bold underline">{pkg.identitas.namaKepsek}</p>
              <p>NIP. {pkg.identitas.nipKepsek || '-'}</p>
            </div>
            <div>
              <p>{pkg.identitas.tglBuat}</p>
              <p>Guru Mata Pelajaran</p>
              <div className="h-14" />
              <p className="font-bold underline">{pkg.identitas.namaGuru}</p>
              <p>NIP. {pkg.identitas.nipGuru || '-'}</p>
            </div>
          </div>
        </section>
      </div>
    );
  };

  return (
    <>
      <div className="space-y-5 no-print">
        {/* Header Banner */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-teal-700 via-cyan-700 to-sky-700 text-white p-5 sm:p-6 shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 w-52 h-52 rounded-full bg-white/10 blur-2xl"
          />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-100 mb-1">
                <ClipboardList className="w-4 h-4" />
                <span>Asesmen Kurikulum Merdeka SMP · UH, ATS, ASAS, ASAJ &amp; Latihan TKA</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                Generator Pembuatan Soal, Kisi-Kisi &amp; Rubrik Penilaian (AI)
              </h1>
              <p className="text-xs sm:text-sm text-teal-50 mt-1">
                Susun naskah soal lengkap dengan <strong>Kisi-Kisi</strong>,{' '}
                <strong>Kunci Jawaban &amp; Pembahasan</strong>, serta{' '}
                <strong>Rubrik Penskoran</strong> — bisa disalin ke Gemini AI atau langsung
                diproses &amp; diunduh menjadi <strong>Word (.docx) &amp; PDF</strong> di aplikasi.
              </p>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-white/15 border border-white/25 backdrop-blur-xs shrink-0 self-start lg:self-auto">
              <button
                type="button"
                onClick={() => setSubTab('generator')}
                className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'generator'
                    ? 'bg-white text-teal-800 shadow-2xs'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Buat Paket Soal</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('history')}
                className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'history'
                    ? 'bg-white text-teal-800 shadow-2xs'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Riwayat ({savedExams.length})</span>
              </button>
            </div>
          </div>
        </div>

        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Database 12 Mapel (Kelas 7–9 Ganjil &amp; Genap) siap digunakan untuk penyusunan kisi-kisi
              &amp; soal otomatis.
            </span>
          </div>
          <span className="text-[11px] font-medium text-emerald-800">
            Auto-save biodata &amp; riwayat paket soal aktif di browser
          </span>
        </div>

        {subTab === 'generator' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* KOLOM KIRI: FORM INPUT */}
              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
                {/* 1. Identitas Sekolah & Penyusun */}
                <section>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-slate-200 pb-2.5 mb-4">
                    <h2 className="font-display text-base font-bold text-teal-800">
                      1. Identitas Sekolah &amp; Penyusun Soal
                    </h2>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleFillFromSchoolConfig}
                        className="px-2.5 py-1 text-xs font-semibold rounded-md bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100 transition-colors"
                      >
                        Isi Profil Sekolah
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearHistory(true)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-600 border border-slate-300 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200 transition-colors"
                      >
                        Hapus Riwayat
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="bs-sekolah"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Nama Sekolah (Satuan Pendidikan)
                      </label>
                      <input
                        id="bs-sekolah"
                        type="text"
                        list="bs_hist_sekolah"
                        value={biodata.sekolah}
                        onChange={(e) => updateBiodataField('sekolah', e.target.value)}
                        placeholder="Contoh: SMP Negeri 1 Nusantara"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                      <datalist id="bs_hist_sekolah">
                        {(biodataHistory.sekolah ?? []).map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label
                        htmlFor="bs-tglBuat"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Tempat &amp; Tanggal Pengesahan
                      </label>
                      <input
                        id="bs-tglBuat"
                        type="text"
                        list="bs_hist_tglBuat"
                        value={biodata.tglBuat}
                        onChange={(e) => updateBiodataField('tglBuat', e.target.value)}
                        placeholder="Contoh: Bekasi, 14 Desember 2026"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                      <datalist id="bs_hist_tglBuat">
                        {(biodataHistory.tglBuat ?? []).map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label
                        htmlFor="bs-namaKepsek"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Nama Kepala Sekolah
                      </label>
                      <input
                        id="bs-namaKepsek"
                        type="text"
                        list="bs_hist_namaKepsek"
                        value={biodata.namaKepsek}
                        onChange={(e) => updateBiodataField('namaKepsek', e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                      <datalist id="bs_hist_namaKepsek">
                        {(biodataHistory.namaKepsek ?? []).map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label
                        htmlFor="bs-nipKepsek"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        NIP Kepala Sekolah
                      </label>
                      <input
                        id="bs-nipKepsek"
                        type="text"
                        list="bs_hist_nipKepsek"
                        value={biodata.nipKepsek}
                        onChange={(e) => updateBiodataField('nipKepsek', e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                      <datalist id="bs_hist_nipKepsek">
                        {(biodataHistory.nipKepsek ?? []).map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label
                        htmlFor="bs-namaGuru"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Nama Guru Penyusun Soal
                      </label>
                      <input
                        id="bs-namaGuru"
                        type="text"
                        list="bs_hist_namaGuru"
                        value={biodata.namaGuru}
                        onChange={(e) => updateBiodataField('namaGuru', e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                      <datalist id="bs_hist_namaGuru">
                        {(biodataHistory.namaGuru ?? []).map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label
                        htmlFor="bs-nipGuru"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        NIP Guru Penyusun
                      </label>
                      <input
                        id="bs-nipGuru"
                        type="text"
                        list="bs_hist_nipGuru"
                        value={biodata.nipGuru}
                        onChange={(e) => updateBiodataField('nipGuru', e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                      <datalist id="bs_hist_nipGuru">
                        {(biodataHistory.nipGuru ?? []).map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </section>

                {/* 2. Peruntukan, Mapel, Materi & TP */}
                <section>
                  <h2 className="font-display text-base font-bold text-teal-800 border-b-2 border-slate-200 pb-2 mb-4">
                    2. Peruntukan Ujian, Materi &amp; Tujuan Pembelajaran (TP)
                  </h2>

                  <div className="space-y-4">
                    {/* Peruntukan Soal */}
                    <div>
                      <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Peruntukan Soal
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {PERUNTUKAN_SOAL_OPTIONS.map((opt) => {
                          const active = peruntukan === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleSelectPeruntukan(opt.value)}
                              title={opt.fullLabel}
                              className={`px-2.5 py-2 rounded-xl border text-center transition-all ${
                                active
                                  ? 'bg-teal-700 text-white border-teal-700 shadow-2xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:border-teal-500 hover:bg-teal-50/50'
                              }`}
                            >
                              <div className="text-xs font-bold">{opt.shortLabel}</div>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {PERUNTUKAN_SOAL_OPTIONS.find((p) => p.value === peruntukan)?.fullLabel} —{' '}
                        {PERUNTUKAN_SOAL_OPTIONS.find((p) => p.value === peruntukan)?.description}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label
                          htmlFor="bs-mapel"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Mata Pelajaran
                        </label>
                        <select
                          id="bs-mapel"
                          value={mapel}
                          onChange={(e) => handleMapelOrKelasChange(e.target.value, kelasSem)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                          htmlFor="bs-kelasSem"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Kelas / Semester
                        </label>
                        <select
                          id="bs-kelasSem"
                          value={kelasSem}
                          onChange={(e) => handleMapelOrKelasChange(mapel, e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        >
                          {KELAS_SEM_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="bs-waktu"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Alokasi Waktu
                        </label>
                        <input
                          id="bs-waktu"
                          type="text"
                          value={alokasiWaktu}
                          onChange={(e) => setAlokasiWaktu(e.target.value)}
                          placeholder="Contoh: 60 menit"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        />
                      </div>
                    </div>

                    {/* Multi-Materi Selection */}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-700">
                            Pilih Cakupan Materi / Bab
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-teal-100 text-teal-800 text-[11px] font-bold">
                            Kelas {currentKeyParts[0]} · Sem. {currentKeyParts[1]}
                          </span>
                        </div>
                        {materiOptions.length > 1 && (
                          <button
                            type="button"
                            onClick={handleSelectAllMateri}
                            className="text-[11px] font-semibold text-teal-700 hover:underline"
                          >
                            Pilih Semua Bab ({materiOptions.length})
                          </button>
                        )}
                      </div>

                      <div className="p-3 rounded-lg border border-slate-300 bg-slate-50 space-y-2">
                        {materiOptions.map((topic) => {
                          const checked = selectedMateriList.includes(topic);
                          return (
                            <label
                              key={topic}
                              className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-800 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleMateri(topic)}
                                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
                              />
                              <span>{topic}</span>
                            </label>
                          );
                        })}

                        <label className="flex items-start gap-2 text-xs sm:text-[13px] font-semibold text-teal-800 cursor-pointer pt-1 border-t border-slate-200">
                          <input
                            type="checkbox"
                            checked={useCustomMateri}
                            onChange={(e) => {
                              const next = e.target.checked;
                              setUseCustomMateri(next);
                              if (next) setTimeout(() => customMateriRef.current?.focus(), 20);
                            }}
                            className="w-4 h-4 mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
                          />
                          <span>Tambah / Ketik Materi Pokok Manual</span>
                        </label>

                        {useCustomMateri && (
                          <input
                            ref={customMateriRef}
                            type="text"
                            value={customMateriInput}
                            onChange={(e) => setCustomMateriInput(e.target.value)}
                            placeholder="Ketik topik / bab materi yang diujikan..."
                            className="w-full px-3 py-2 text-sm bg-white border border-teal-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                          />
                        )}
                      </div>
                    </div>

                    {/* TP Checklist & Mode Otomatis AI */}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-slate-700">
                          Tujuan Pembelajaran (TP) yang Diujikan
                        </span>
                        <span className="text-[11px] font-semibold text-teal-800">
                          Otomatis menjadi dasar Kisi-Kisi Soal
                        </span>
                      </div>

                      <div
                        className={`p-3 rounded-lg border border-slate-300 bg-slate-50 transition-opacity max-h-56 overflow-y-auto space-y-2 ${
                          autoAiTp ? 'opacity-50 pointer-events-none' : 'opacity-100'
                        }`}
                      >
                        {availableTpOptions.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            Pilih minimal satu Materi/Bab di atas untuk memuat rekomendasi TP, atau
                            aktifkan Mode Otomatis AI.
                          </p>
                        ) : (
                          availableTpOptions.map((tpItem) => {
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
                                  className="w-4 h-4 mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
                                />
                                <span>{tpItem}</span>
                              </label>
                            );
                          })
                        )}
                      </div>

                      <div className="mt-2.5 p-2.5 rounded-lg bg-sky-50 border border-sky-200">
                        <label className="flex items-start gap-2 text-xs sm:text-[13px] font-semibold text-sky-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoAiTp}
                            onChange={(e) => handleToggleAutoAiTp(e.target.checked)}
                            className="w-4 h-4 mt-0.5 rounded border-sky-300 text-teal-700 focus:ring-teal-600 shrink-0"
                          />
                          <span>
                            Mode Otomatis AI: Biarkan AI memetakan TP terbaik sesuai materi terpilih
                            &amp; CP Fase D
                          </span>
                        </label>
                      </div>

                      <label
                        htmlFor="bs-tp-text"
                        className="block text-xs font-semibold text-slate-600 mt-2.5 mb-1"
                      >
                        Daftar TP Terpilih (Dapat diedit atau ditambah manual):
                      </label>
                      <textarea
                        id="bs-tp-text"
                        rows={3}
                        disabled={autoAiTp}
                        value={
                          autoAiTp
                            ? '[Otomatis dipetakan AI sesuai materi terpilih dan CP Fase D Kurikulum Merdeka]'
                            : tpText
                        }
                        onChange={(e) => setTpText(e.target.value)}
                        placeholder="Centang TP di atas atau ketik TP yang ingin diujikan..."
                        className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 ${
                          autoAiTp ? 'bg-slate-200 text-slate-600' : 'bg-white'
                        }`}
                      />
                    </div>
                  </div>
                </section>

                {/* 3. Jenis, Bentuk, Jumlah & Tingkat Kesukaran Soal */}
                <section>
                  <h2 className="font-display text-base font-bold text-teal-800 border-b-2 border-slate-200 pb-2 mb-4">
                    3. Jenis, Bentuk, Jumlah &amp; Tingkat Kesukaran Soal
                  </h2>

                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="bs-jenis"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Jenis / Karakteristik Soal
                        </label>
                        <select
                          id="bs-jenis"
                          value={jenisSoal}
                          onChange={(e) => setJenisSoal(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        >
                          {JENIS_SOAL_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="bs-bentuk"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Bentuk Soal
                        </label>
                        <select
                          id="bs-bentuk"
                          value={bentukSoal}
                          onChange={(e) => setBentukSoal(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        >
                          {BENTUK_SOAL_UJIAN_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {bentukSoal.toLowerCase().includes('campuran') && (
                      <div>
                        <label
                          htmlFor="bs-komposisi"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Rincian Komposisi Bentuk Soal (Opsional)
                        </label>
                        <input
                          id="bs-komposisi"
                          type="text"
                          value={komposisiBentuk}
                          onChange={(e) => setKomposisiBentuk(e.target.value)}
                          placeholder="Contoh: 10 Pilihan Ganda, 5 PG Kompleks, 5 Uraian"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="bs-jumlah"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Jumlah Soal (1–40 butir)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="bs-jumlah"
                            type="number"
                            min={1}
                            max={40}
                            value={jumlahSoal}
                            onChange={(e) =>
                              setJumlahSoal(Math.max(1, Math.min(40, Number(e.target.value) || 1)))
                            }
                            className="w-24 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                          />
                          <div className="flex flex-wrap gap-1">
                            {[5, 10, 15, 20, 25, 30].map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => setJumlahSoal(n)}
                                className={`px-2 py-1 text-xs font-semibold rounded-md border transition-colors ${
                                  jumlahSoal === n
                                    ? 'bg-teal-700 text-white border-teal-700'
                                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:border-teal-500'
                                }`}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="bs-kesukaran"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Tingkat Kesukaran Soal
                        </label>
                        <select
                          id="bs-kesukaran"
                          value={tingkatKesukaran}
                          onChange={(e) => setTingkatKesukaran(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        >
                          {TINGKAT_KESUKARAN_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="bs-level"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Distribusi Level Kognitif (Taksonomi Bloom C1–C6)
                      </label>
                      <select
                        id="bs-level"
                        value={levelKognitif}
                        onChange={(e) => setLevelKognitif(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      >
                        {LEVEL_KOGNITIF_SOAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                      <label className="flex items-start gap-2 text-xs sm:text-sm font-semibold text-sky-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sertakanStimulus}
                          onChange={(e) => setSertakanStimulus(e.target.checked)}
                          className="w-4 h-4 mt-0.5 rounded border-sky-300 text-teal-700 focus:ring-teal-600 shrink-0"
                        />
                        <span>
                          Sertakan Stimulus Kontekstual (wacana singkat, data tabel, atau studi kasus
                          sebelum pertanyaan penalaran/HOTS/TKA)
                        </span>
                      </label>
                    </div>

                    <div>
                      <label
                        htmlFor="bs-catatan"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Catatan / Fokus Khusus Guru (Opsional)
                      </label>
                      <input
                        id="bs-catatan"
                        type="text"
                        value={catatanKhusus}
                        onChange={(e) => setCatatanKhusus(e.target.value)}
                        placeholder="Misal: Sertakan soal berbasis lingkungan sekolah / numerasi grafik"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleGeneratePrompt}
                      className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-gradient-to-r from-teal-700 to-sky-700 hover:from-teal-800 hover:to-sky-800 rounded-xl shadow-sm transition-all"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Generate Prompt Pembuatan Soal</span>
                    </button>
                  </div>
                </section>
              </div>

              {/* KOLOM KANAN: HASIL PROMPT & OPSI LANJUTKAN KE GEMINI AI */}
              <div
                ref={outputCardRef}
                className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-3 xl:sticky xl:top-20"
              >
                <h2 className="font-display text-base font-bold text-teal-800 border-b-2 border-slate-200 pb-2">
                  4. Hasil Prompt &amp; Proses Gemini AI
                </h2>
                <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                  Prompt sudah mencakup spesifikasi <strong>{peruntukan}</strong>,{' '}
                  <strong>Kisi-Kisi</strong>, <strong>Naskah Soal</strong>,{' '}
                  <strong>Kunci &amp; Pembahasan</strong>, serta <strong>Rubrik Penskoran</strong>.
                </p>

                <textarea
                  ref={outputTextareaRef}
                  readOnly
                  value={outputPrompt}
                  placeholder="Klik 'Generate Prompt Pembuatan Soal' di sebelah kiri untuk membuat prompt lengkap, atau klik langsung 'Proses Langsung di Aplikasi' di bawah..."
                  className="w-full h-[440px] sm:h-[520px] font-mono text-xs sm:text-[13px] leading-relaxed bg-slate-900 text-slate-50 placeholder:text-slate-400 p-4 rounded-xl border border-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 resize-y"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt()}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-2xs transition-colors"
                  >
                    <ClipboardCopy className="w-4 h-4 shrink-0" />
                    <span>Salin Prompt ke Clipboard</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPromptPdf}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-2xs transition-colors"
                  >
                    <FileDown className="w-4 h-4 shrink-0" />
                    <span>Download Prompt (PDF)</span>
                  </button>
                </div>

                {/* Opsi Lanjutkan ke Gemini AI */}
                <div
                  className={`mt-2 p-3.5 rounded-xl border transition-all space-y-2.5 ${
                    outputPrompt.trim()
                      ? 'bg-gradient-to-br from-sky-50 via-teal-50 to-indigo-50 border-sky-300 shadow-2xs'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Wand2 className="w-3.5 h-3.5 text-sky-700" />
                      <span>Opsi Lanjutkan ke Gemini AI</span>
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Buka situs <strong>Gemini AI</strong> dengan prompt tersalin otomatis, atau
                      proses langsung di dalam aplikasi menjadi Kisi-Kisi, Soal, Kunci &amp; Rubrik
                      siap unduh Word/PDF.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href="https://gemini.google.com/app"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => void handleOpenGeminiLink(e)}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-2xs transition-colors text-center"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>Salin &amp; Buka Gemini AI</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleProcessWithAppGeminiAi()}
                      disabled={generatingAi}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-teal-900 bg-white border border-teal-300 hover:bg-teal-50 disabled:opacity-60 rounded-xl shadow-2xs transition-colors"
                    >
                      {generatingAi ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>Menyusun Soal...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 shrink-0 text-teal-700" />
                          <span>Proses Langsung di Aplikasi</span>
                        </>
                      )}
                    </button>
                  </div>

                  {aiError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      {aiError}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* HASIL PAKET SOAL LENGKAP DI APLIKASI (TERPISAH LEMBAR SOAL SISWA & PERANGKAT GURU) */}
            {generatedExam && (
              <section
                ref={aiResultRef}
                className="bg-white border border-teal-200 rounded-2xl shadow-sm overflow-hidden"
              >
                <div className="px-5 py-4 bg-gradient-to-r from-teal-700 via-cyan-700 to-sky-700 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-100 mb-0.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Lembar Soal Siswa &amp; Perangkat Guru (Terpisah Siap Cetak)</span>
                    </div>
                    <h2 className="font-display text-base sm:text-lg font-bold truncate">
                      {generatedExam.judulUjian}
                    </h2>
                    <p className="text-xs text-teal-50">
                      {generatedExam.identitas.mapel} · {generatedExam.identitas.kelasSem} ·{' '}
                      {generatedExam.daftarSoal.length} Butir ({generatedExam.identitas.peruntukan}) ·{' '}
                      {generatedExam.identitas.alokasiWaktu}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void exportExamPackageDocx(generatedExam, { exportMode: 'complete', config: db.config })}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-900 bg-white/95 hover:bg-white rounded-xl shadow-2xs transition-colors"
                      title="Satu file Word berisi Lembar Soal Siswa di halaman awal, lalu page break untuk Kisi-Kisi, Kartu Soal & Rubrik"
                    >
                      <FileText className="w-3.5 h-3.5 text-sky-700" />
                      <span>Paket Lengkap Word</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportExamPackagePdf(generatedExam, { exportMode: 'complete', config: db.config })}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-800/80 hover:bg-slate-900 rounded-xl shadow-2xs transition-colors"
                      title="Satu file PDF berisi Lembar Soal Siswa di halaman awal, lalu halaman terpisah untuk Kisi-Kisi, Kartu Soal & Rubrik"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>Paket Lengkap PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveToHistory}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-2xs transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savedCurrentId ? 'Tersimpan' : 'Simpan Riwayat'}</span>
                    </button>
                  </div>
                </div>

                {/* Strip Aksi Terpisah: Lembar Soal Siswa vs Perangkat Guru */}
                <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <p className="text-xs font-bold text-teal-950">
                        1. Lembar Soal Siswa (Terpisah &amp; Bersih)
                      </p>
                      <p className="text-[11px] text-teal-800">
                        Hanya Kop Sekolah, Identitas Siswa &amp; Naskah Soal — siap print/fotokopi untuk siswa.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPrintPreviewMode('student')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak Soal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => exportExamPackagePdf(generatedExam, { exportMode: 'student', config: db.config })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>PDF Siswa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void exportExamPackageDocx(generatedExam, { exportMode: 'student', config: db.config })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-sky-800 bg-white border border-sky-200 hover:bg-sky-50 rounded-lg transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Word Siswa</span>
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <p className="text-xs font-bold text-sky-950">
                        2. Perangkat Guru (Kisi-Kisi, Kartu Soal &amp; Rubrik)
                      </p>
                      <p className="text-[11px] text-sky-800">
                        Lembaran khusus guru: Kisi-Kisi, Kartu Soal, Kunci Jawaban &amp; Rubrik Penskoran.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPrintPreviewMode('teacher')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak Perangkat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => exportExamPackagePdf(generatedExam, { exportMode: 'teacher', config: db.config })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>PDF Guru</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void exportExamPackageDocx(generatedExam, { exportMode: 'teacher', config: db.config })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-sky-800 bg-white border border-sky-200 hover:bg-sky-50 rounded-lg transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Word Guru</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Sub-tabs inside Generated Exam Result */}
                <div className="px-5 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'soal', label: `Lembar Soal Siswa (${generatedExam.daftarSoal.length})` },
                      { id: 'kisi', label: `Kisi-Kisi (${generatedExam.kisiKisi.length})` },
                      { id: 'kartu', label: `Kartu Soal (${kartuSoalList.length})` },
                      { id: 'kunci', label: 'Kunci & Pembahasan' },
                      { id: 'rubrik', label: 'Rubrik Penilaian & Pengesahan' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setResultTab(t.id)}
                      className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors ${
                        resultTab === t.id
                          ? 'bg-white text-teal-800 border-teal-700'
                          : 'text-slate-600 border-transparent hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="p-5 sm:p-7 space-y-6 text-sm text-slate-800">
                  {resultTab === 'soal' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <p className="text-xs text-slate-600">
                          Pratinjau <strong>Lembar Soal Siswa</strong> yang terpisah dari kisi-kisi, kartu soal, kunci, dan rubrik penilaian.
                        </p>
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={showQuestionBadgesOnScreen}
                            onChange={(e) => setShowQuestionBadgesOnScreen(e.target.checked)}
                            className="w-3.5 h-3.5 accent-teal-700 rounded"
                          />
                          <span>Tampilkan tag level/skor (cek guru)</span>
                        </label>
                      </div>

                      {/* Lembaran Kertas Putih Siap Cetak */}
                      <div className="max-w-3xl mx-auto bg-white border border-slate-300 rounded-xl shadow-xs p-5 sm:p-8 space-y-5">
                        <KopSuratHeader config={db.config} />

                        <div className="text-center space-y-0.5">
                          <h3 className="font-display text-base sm:text-lg font-bold uppercase text-slate-950">
                            {generatedExam.judulUjian}
                          </h3>
                          <p className="text-xs text-slate-600">
                            Tahun Ajaran {generatedExam.identitas.tahunAjaran} ·{' '}
                            {generatedExam.identitas.kelasSem} · Alokasi Waktu:{' '}
                            {generatedExam.identitas.alokasiWaktu}
                          </p>
                        </div>

                        <table className="w-full border-collapse border border-slate-400 text-xs">
                          <tbody>
                            <tr>
                              <td className="border border-slate-400 px-3 py-1.5 w-1/2">
                                <strong>Mata Pelajaran:</strong> {generatedExam.identitas.mapel}
                              </td>
                              <td className="border border-slate-400 px-3 py-1.5 w-1/2">
                                <strong>Alokasi Waktu:</strong> {generatedExam.identitas.alokasiWaktu}
                              </td>
                            </tr>
                            <tr>
                              <td className="border border-slate-400 px-3 py-1.5">
                                <strong>Kelas / Semester:</strong> {generatedExam.identitas.kelasSem}
                              </td>
                              <td className="border border-slate-400 px-3 py-1.5">
                                <strong>Hari / Tanggal:</strong> .......................................
                              </td>
                            </tr>
                            <tr>
                              <td className="border border-slate-400 px-3 py-1.5">
                                <strong>Nama Siswa:</strong> ...........................................
                              </td>
                              <td className="border border-slate-400 px-3 py-1.5">
                                <strong>No. Absen / Kelas:</strong> ....... / ................
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        {generatedExam.petunjukUmum.length > 0 && (
                          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-xs">
                            <p className="font-bold text-slate-900">Petunjuk Umum Pengerjaan:</p>
                            <ol className="list-decimal pl-4 space-y-0.5 text-slate-700">
                              {generatedExam.petunjukUmum.map((p, idx) => (
                                <li key={idx}>{p}</li>
                              ))}
                            </ol>
                          </div>
                        )}

                        <div className="border-y border-slate-900 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-900">
                          Naskah Soal ({generatedExam.daftarSoal.length} Butir Soal)
                        </div>

                        <div className="space-y-4">
                          {generatedExam.daftarSoal.map((s) => (
                            <article key={s.nomor} className="space-y-2">
                              {showQuestionBadgesOnScreen && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                                  <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                                    {s.bentuk}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900">
                                    {s.levelKognitif}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                                    {s.tingkatKesukaran}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                                    Skor: {s.skorMaksimal}
                                  </span>
                                </div>
                              )}

                              {s.stimulus && (
                                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 italic whitespace-pre-line">
                                  <strong className="not-italic text-slate-900">
                                    Perhatikan stimulus untuk soal nomor {s.nomor}:{' '}
                                  </strong>
                                  {s.stimulus}
                                </div>
                              )}

                              <p className="text-sm font-medium text-slate-950 whitespace-pre-line leading-relaxed">
                                {s.nomor}. {s.pertanyaan}
                              </p>

                              {Array.isArray(s.pilihanGanda) && s.pilihanGanda.length > 0 && (
                                <ul className="pl-5 space-y-1 text-xs sm:text-sm text-slate-800">
                                  {s.pilihanGanda.map((opt, idx) => (
                                    <li key={idx} className="whitespace-pre-line">
                                      {opt}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </article>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {resultTab === 'kisi' && (
                    <div className="space-y-4">
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs border-collapse">
                          <thead className="bg-sky-50 text-slate-800">
                            <tr>
                              <th className="p-2.5 text-left border-b border-slate-200 w-10">No</th>
                              <th className="p-2.5 text-left border-b border-slate-200">Materi / Bab</th>
                              <th className="p-2.5 text-left border-b border-slate-200">
                                Tujuan Pembelajaran (TP)
                              </th>
                              <th className="p-2.5 text-left border-b border-slate-200">
                                Indikator Soal
                              </th>
                              <th className="p-2.5 text-left border-b border-slate-200">Bentuk</th>
                              <th className="p-2.5 text-left border-b border-slate-200">Level</th>
                              <th className="p-2.5 text-left border-b border-slate-200">
                                Kesukaran
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {generatedExam.kisiKisi.map((k) => (
                              <tr key={k.nomorSoal} className="hover:bg-slate-50/80">
                                <td className="p-2.5 font-bold align-top">{k.nomorSoal}</td>
                                <td className="p-2.5 align-top">{k.materi}</td>
                                <td className="p-2.5 align-top">{k.tp}</td>
                                <td className="p-2.5 align-top">{k.indikatorSoal}</td>
                                <td className="p-2.5 align-top">{k.bentukSoal}</td>
                                <td className="p-2.5 font-semibold align-top">{k.levelKognitif}</td>
                                <td className="p-2.5 align-top">
                                  <span
                                    className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                                      k.tingkatKesukaran.toLowerCase().includes('sulit')
                                        ? 'bg-rose-100 text-rose-800'
                                        : k.tingkatKesukaran.toLowerCase().includes('mudah')
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {k.tingkatKesukaran}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {resultTab === 'kartu' && (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-600">
                        Format <strong>Kartu Soal Resmi</strong> terpisah untuk arsip administrasi guru (memuat identitas, TP, indikator, rumusan soal, kunci jawaban, dan skor per nomor).
                      </p>
                      <div className="grid grid-cols-1 gap-4">
                        {kartuSoalList.map((kartu) => (
                          <div
                            key={kartu.nomor}
                            className="overflow-x-auto border border-slate-300 rounded-xl shadow-2xs"
                          >
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr className="bg-sky-50 text-slate-900">
                                  <th
                                    colSpan={2}
                                    className="px-3.5 py-2 text-left font-bold border-b border-slate-300"
                                  >
                                    KARTU SOAL NOMOR {kartu.nomor} · {generatedExam.identitas.peruntukan} ({generatedExam.identitas.mapel})
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                <tr className="bg-slate-50/70">
                                  <td className="px-3.5 py-2 border-r border-slate-200 w-1/2">
                                    <strong>Satuan Pendidikan:</strong> {generatedExam.identitas.sekolah}
                                    <br />
                                    <strong>Kelas / Semester:</strong> {generatedExam.identitas.kelasSem}
                                  </td>
                                  <td className="px-3.5 py-2 w-1/2">
                                    <strong>Bentuk Soal:</strong> {kartu.bentuk}
                                    <br />
                                    <strong>Level / Kesukaran:</strong> {kartu.levelKognitif} · {kartu.tingkatKesukaran}
                                  </td>
                                </tr>
                                <tr>
                                  <th className="px-3.5 py-2 text-left bg-slate-50 font-semibold border-r border-slate-200 w-44 sm:w-56 align-top">
                                    Materi / Pokok Bahasan
                                  </th>
                                  <td className="px-3.5 py-2 align-top">{kartu.materi}</td>
                                </tr>
                                <tr>
                                  <th className="px-3.5 py-2 text-left bg-slate-50 font-semibold border-r border-slate-200 align-top">
                                    Tujuan Pembelajaran (TP)
                                  </th>
                                  <td className="px-3.5 py-2 align-top">{kartu.tp}</td>
                                </tr>
                                <tr>
                                  <th className="px-3.5 py-2 text-left bg-slate-50 font-semibold border-r border-slate-200 align-top">
                                    Indikator Soal
                                  </th>
                                  <td className="px-3.5 py-2 align-top">{kartu.indikatorSoal}</td>
                                </tr>
                                <tr>
                                  <th className="px-3.5 py-2 text-left bg-slate-50 font-semibold border-r border-slate-200 align-top">
                                    Rumusan Butir Soal
                                  </th>
                                  <td className="px-3.5 py-2 align-top whitespace-pre-line">
                                    {kartu.stimulus ? (
                                      <span className="block italic text-slate-600 mb-1.5">
                                        [Stimulus] {kartu.stimulus}
                                      </span>
                                    ) : null}
                                    <span className="font-medium text-slate-900">
                                      {kartu.nomor}. {kartu.pertanyaan}
                                    </span>
                                    {Array.isArray(kartu.pilihanGanda) && kartu.pilihanGanda.length > 0 && (
                                      <span className="block pl-3 mt-1 text-slate-700">
                                        {kartu.pilihanGanda.join('\n')}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                                <tr className="bg-emerald-50/50">
                                  <th className="px-3.5 py-2 text-left font-semibold text-emerald-950 border-r border-slate-200 align-top">
                                    Kunci Jawaban &amp; Skor ({kartu.skorMaksimal})
                                  </th>
                                  <td className="px-3.5 py-2 align-top whitespace-pre-line">
                                    <span className="font-bold text-emerald-900">{kartu.kunciJawaban}</span>
                                    {kartu.pembahasan ? (
                                      <span className="block text-slate-700 mt-1">
                                        Pembahasan: {kartu.pembahasan}
                                      </span>
                                    ) : null}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {resultTab === 'kunci' && (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs sm:text-sm border-collapse">
                        <thead className="bg-emerald-50 text-slate-800">
                          <tr>
                            <th className="p-3 text-left border-b border-slate-200 w-12">No</th>
                            <th className="p-3 text-left border-b border-slate-200 w-36">
                              Bentuk &amp; Level
                            </th>
                            <th className="p-3 text-left border-b border-slate-200 w-52">
                              Kunci Jawaban
                            </th>
                            <th className="p-3 text-left border-b border-slate-200">
                              Pembahasan / Penyelesaian
                            </th>
                            <th className="p-3 text-left border-b border-slate-200 w-16">Skor</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {generatedExam.daftarSoal.map((s) => (
                            <tr key={s.nomor} className="hover:bg-slate-50/80">
                              <td className="p-3 font-bold align-top">{s.nomor}</td>
                              <td className="p-3 text-xs align-top">
                                <div className="font-semibold text-slate-800">{s.bentuk}</div>
                                <div className="text-slate-500">
                                  {s.levelKognitif} · {s.tingkatKesukaran}
                                </div>
                              </td>
                              <td className="p-3 font-semibold text-emerald-900 align-top whitespace-pre-line">
                                {s.kunciJawaban}
                              </td>
                              <td className="p-3 text-slate-700 align-top whitespace-pre-line">
                                {s.pembahasan}
                              </td>
                              <td className="p-3 font-bold align-top">{s.skorMaksimal}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {resultTab === 'rubrik' && (
                    <div className="space-y-6">
                      <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                        <div>
                          <span className="font-bold text-teal-950">Total Skor Maksimal: </span>
                          <span className="font-bold text-teal-800">
                            {generatedExam.rubrikPenilaian.totalSkorMaksimal}
                          </span>
                        </div>
                        <div className="font-semibold text-teal-900">
                          {generatedExam.rubrikPenilaian.rumusNilaiAkhir}
                        </div>
                      </div>

                      {generatedExam.rubrikPenilaian.pedomanPerBentuk.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                            Pedoman Bobot Skor per Bentuk Soal
                          </h3>
                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-xs border-collapse">
                              <thead className="bg-slate-100 text-slate-800">
                                <tr>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Bentuk Soal
                                  </th>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Jumlah Butir
                                  </th>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Skor / Butir
                                  </th>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Total Skor
                                  </th>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Keterangan
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {generatedExam.rubrikPenilaian.pedomanPerBentuk.map((r, i) => (
                                  <tr key={i}>
                                    <td className="p-2.5 font-semibold">{r.bentukSoal}</td>
                                    <td className="p-2.5">{r.jumlahButir}</td>
                                    <td className="p-2.5">{r.skorPerButir}</td>
                                    <td className="p-2.5 font-bold">{r.totalSkor}</td>
                                    <td className="p-2.5">{r.keterangan}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {generatedExam.rubrikPenilaian.rubrikUraian.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                            Rubrik Penskoran Analitik
                          </h3>
                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-xs border-collapse">
                              <thead className="bg-slate-100 text-slate-800">
                                <tr>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Nomor / Kriteria
                                  </th>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Skor Penuh
                                  </th>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Skor Sebagian
                                  </th>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Skor Minimum
                                  </th>
                                  <th className="p-2.5 text-left border-b border-slate-200">
                                    Maks
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {generatedExam.rubrikPenilaian.rubrikUraian.map((r, i) => (
                                  <tr key={i}>
                                    <td className="p-2.5 font-semibold align-top">
                                      {r.nomorAtauKriteria}
                                    </td>
                                    <td className="p-2.5 align-top">{r.skorPenuh}</td>
                                    <td className="p-2.5 align-top">{r.skorSebagian}</td>
                                    <td className="p-2.5 align-top">{r.skorMinim}</td>
                                    <td className="p-2.5 font-bold align-top">{r.skorMaks}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm space-y-1">
                        <p className="font-bold text-slate-900">
                          Kriteria Ketuntasan &amp; Tindak Lanjut
                        </p>
                        <p className="text-slate-700 whitespace-pre-line">
                          {generatedExam.rubrikPenilaian.kriteriaKetuntasan}
                        </p>
                      </div>

                      {/* Blok Tanda Tangan */}
                      <div className="pt-4 border-t border-slate-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 px-2 sm:px-6 text-xs sm:text-sm text-slate-900">
                          <div>
                            <p>Mengetahui,</p>
                            <p>Kepala {generatedExam.identitas.sekolah}</p>
                            <div className="h-16" />
                            <p className="font-bold underline">
                              {generatedExam.identitas.namaKepsek}
                            </p>
                            <p>NIP. {generatedExam.identitas.nipKepsek || '-'}</p>
                          </div>
                          <div>
                            <p>{generatedExam.identitas.tglBuat}</p>
                            <p>Guru Mata Pelajaran</p>
                            <div className="h-16" />
                            <p className="font-bold underline">
                              {generatedExam.identitas.namaGuru}
                            </p>
                            <p>NIP. {generatedExam.identitas.nipGuru || '-'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        ) : (
          /* TAB RIWAYAT PAKET SOAL */
          <div className="space-y-4">
            {savedExams.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2.5">
                <Archive className="w-10 h-10 text-slate-400 mx-auto" />
                <h2 className="font-display text-base font-bold text-slate-800">
                  Belum Ada Riwayat Paket Soal Tersimpan
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                  Paket soal yang Anda buat melalui &ldquo;Proses Langsung di Aplikasi&rdquo; dan
                  disimpan ke riwayat akan muncul di sini agar mudah dibuka atau diekspor ulang.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {savedExams.map((pkg) => (
                  <article
                    key={pkg.id || pkg.judulUjian}
                    className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xs"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 font-bold border border-teal-200">
                          {pkg.identitas.peruntukan}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                          {pkg.identitas.mapel}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 font-medium">
                          {pkg.daftarSoal.length} Soal
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {pkg.judulUjian}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {pkg.identitas.materiList.join(', ')}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setGeneratedExam(pkg);
                            setSavedCurrentId(pkg.id ?? null);
                            setResultTab('soal');
                            setSubTab('generator');
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors"
                        >
                          Buka Paket
                        </button>
                        <button
                          type="button"
                          onClick={() => exportExamPackagePdf(pkg, { exportMode: 'student', config: db.config })}
                          className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                          title="Unduh Lembar Soal Siswa (.pdf)"
                        >
                          PDF Siswa
                        </button>
                        <button
                          type="button"
                          onClick={() => void exportExamPackageDocx(pkg, { exportMode: 'student', config: db.config })}
                          className="px-2.5 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors"
                          title="Unduh Lembar Soal Siswa (.docx)"
                        >
                          Word Siswa
                        </button>
                        <button
                          type="button"
                          onClick={() => exportExamPackagePdf(pkg, { exportMode: 'teacher', config: db.config })}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors"
                          title="Unduh Perangkat Guru: Kisi-Kisi, Kartu Soal, Kunci & Rubrik (.pdf)"
                        >
                          PDF Guru
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteSavedExam(pkg.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                        aria-label="Hapus riwayat paket soal"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lembar Cetak Terpisah (Hanya aktif saat Print / Pratinjau Cetak) */}
      {generatedExam && printPreviewMode && (
        <div className="hidden print:block">
          {printPreviewMode === 'student'
            ? renderStudentSheetContent(generatedExam)
            : renderTeacherPackContent(generatedExam)}
        </div>
      )}

      <PrintPreviewModal
        open={Boolean(generatedExam && printPreviewMode)}
        onClose={() => setPrintPreviewMode(null)}
        title={
          printPreviewMode === 'student'
            ? `Cetak Lembar Soal Siswa — ${generatedExam?.identitas.mapel ?? ''}`
            : `Cetak Perangkat Guru (Kisi-Kisi, Kartu Soal & Rubrik) — ${generatedExam?.identitas.mapel ?? ''}`
        }
        subtitle={
          printPreviewMode === 'student'
            ? 'Lembaran khusus siswa (tanpa kisi-kisi, kartu soal, kunci, atau rubrik)'
            : 'Lembaran khusus arsip guru (halaman terpisah per komponen)'
        }
        paperOrientation="portrait"
        onPrintNow={() =>
          printPreviewMode && handlePrintExamSheet(printPreviewMode)
        }
        onDownloadPdf={
          generatedExam && printPreviewMode
            ? () =>
                exportExamPackagePdf(generatedExam, {
                  exportMode: printPreviewMode,
                  config: db.config,
                })
            : undefined
        }
      >
        {generatedExam &&
          (printPreviewMode === 'student'
            ? renderStudentSheetContent(generatedExam)
            : renderTeacherPackContent(generatedExam))}
      </PrintPreviewModal>

      <ConfirmDialog
        open={confirmClearHistory}
        title="Hapus Riwayat Biodata?"
        message="Hapus semua biodata dan riwayat saran ketik yang tersimpan?"
        confirmLabel="Ya, Hapus Riwayat"
        danger
        onCancel={() => setConfirmClearHistory(false)}
        onConfirm={handleClearSavedBiodata}
      />
    </>
  );
}
