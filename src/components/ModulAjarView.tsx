import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookMarked,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  FileDown,
  FileText,
  Loader2,
  Printer,
  Save,
  Search,
  Sparkles,
  Trash2,
  Wand2,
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
  exportPromptPdf,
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
import { getAllowedSubjectsForUser } from '../utils/teachingAssignments.ts';
import {
  getMergedTpBankOptions,
  loadBankTpFromStorage,
  removeBankTpItemFromStorage,
} from '../utils/tpBankStorage.ts';
import { KopSuratHeader } from './KopSuratHeader.tsx';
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

export function ModulAjarView({
  db,
  currentUser,
  selectedSubjectId,
  onChangeSubject: _onChangeSubject,
  onSaveModule,
  onDeleteModule,
  onNotify,
}: ModulAjarViewProps) {
  const [subTab, setSubTab] = useState<'generator' | 'archive'>('generator');

  // === Fitur Simpan & Riwayat Biodata Otomatis (localStorage + datalist) ===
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

  // Output Prompt Box & Direct Gemini AI Output
  const [outputPrompt, setOutputPrompt] = useState<string>('');
  const [generatingFullAi, setGeneratingFullAi] = useState(false);
  const [aiFullError, setAiFullError] = useState<string | null>(null);
  const [generatedModul, setGeneratedModul] = useState<GeneratedFullModulAjar | null>(null);
  const [savingArchive, setSavingArchive] = useState(false);
  const [savedArchiveId, setSavedArchiveId] = useState<string | null>(null);
  const outputTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const outputCardRef = useRef<HTMLDivElement | null>(null);
  const aiResultRef = useRef<HTMLDivElement | null>(null);

  // Archive & TP Bank state
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveSubjectFilter, setArchiveSubjectFilter] = useState<string>('ALL');
  const [deleteTarget, setDeleteTarget] = useState<TeachingModule | null>(null);
  const [printPreviewModule, setPrintPreviewModule] = useState<TeachingModule | null>(null);
  const [bankTpLocal, setBankTpLocal] = useState<BankTpItem[]>(() => loadBankTpFromStorage());

  // Auto-save biodata ke localStorage setiap kali input berubah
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

  const handleGeneratePrompt = () => {
    if (materiSelect === 'CUSTOM' && !materiCustom.trim()) {
      onNotify('error', 'Ketik topik / sub-materi manual terlebih dahulu.');
      materiCustomInputRef.current?.focus();
      return;
    }

    commitBiodataHistory(biodata);
    const promptText = buildModulPromptFromHtmlSpec(currentFormInput);
    setOutputPrompt(promptText);
    onNotify('success', 'Prompt Modul Ajar lengkap berhasil dibuat.');

    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setTimeout(() => {
        outputCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  };

  const handleCopyPrompt = async () => {
    if (!outputPrompt.trim()) {
      onNotify('error', "Silakan klik tombol 'Generate Prompt Modul Ajar' terlebih dahulu!");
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
      onNotify('success', 'Prompt berhasil disalin! Silakan tempel (Paste) di Gemini.');
    } catch {
      try {
        document.execCommand('copy');
        onNotify('success', 'Prompt berhasil disalin! Silakan tempel (Paste) di Gemini.');
      } catch {
        onNotify('error', 'Gagal menyalin prompt ke clipboard.');
      }
    }
  };

  const handleDownloadPromptPdf = () => {
    if (!outputPrompt.trim()) {
      onNotify('error', "Silakan klik tombol 'Generate Prompt Modul Ajar' terlebih dahulu!");
      return;
    }
    try {
      exportPromptPdf(outputPrompt, mapel, kelasSem);
      onNotify('success', 'File PDF prompt berhasil diunduh.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat file PDF prompt.',
      );
    }
  };

  const handleOpenGeminiLink = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    let textToCopy = outputPrompt.trim();
    if (!textToCopy) {
      if (materiSelect === 'CUSTOM' && !materiCustom.trim()) {
        e.preventDefault();
        onNotify('error', 'Ketik topik / sub-materi manual terlebih dahulu.');
        materiCustomInputRef.current?.focus();
        return;
      }
      commitBiodataHistory(biodata);
      textToCopy = buildModulPromptFromHtmlSpec(currentFormInput);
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
        'Prompt sudah disalin otomatis! Tempel (Paste / Ctrl+V) di halaman Gemini AI yang terbuka.',
      );
    } catch {
      onNotify(
        'info',
        'Halaman Gemini AI dibuka. Jika belum tersalin otomatis, klik Salin Prompt ke Clipboard terlebih dahulu.',
      );
    }
  };

  const handleProcessWithAppGeminiAi = async () => {
    if (materiSelect === 'CUSTOM' && !materiCustom.trim()) {
      onNotify('error', 'Ketik topik / sub-materi manual terlebih dahulu.');
      materiCustomInputRef.current?.focus();
      return;
    }

    commitBiodataHistory(biodata);
    if (!outputPrompt.trim()) {
      setOutputPrompt(buildModulPromptFromHtmlSpec(currentFormInput));
    }

    setAiFullError(null);
    setGeneratingFullAi(true);
    try {
      const result = await generateFullModulAjarAi(currentFormInput);
      setGeneratedModul(result);
      setSavedArchiveId(null);
      onNotify('success', 'Modul Ajar lengkap berhasil disusun oleh Gemini AI.');
      setTimeout(() => {
        aiResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memproses Modul Ajar via Gemini AI.';
      setAiFullError(msg);
      onNotify('error', msg);
    } finally {
      setGeneratingFullAi(false);
    }
  };

  const handleDownloadGeneratedWord = async () => {
    if (!generatedModul) return;
    try {
      await exportFullModulAjarDocx(generatedModul, db.config);
      onNotify('success', 'File Modul Ajar Word (.docx) berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengunduh file Word.');
    }
  };

  const handleDownloadGeneratedPdf = () => {
    if (!generatedModul) return;
    try {
      exportFullModulAjarPDF(generatedModul, db.config);
      onNotify('success', 'File Modul Ajar PDF (.pdf) berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengunduh file PDF.');
    }
  };

  const permittedSubjectForSave = useMemo(() => {
    const allowed = getAllowedSubjectsForUser(currentUser, db.subjects);
    const matched = allowed.find(
      (s) => matchMapelOptionFromSubjectName(s.nama) === (generatedModul?.identitas.mapel ?? mapel),
    );
    return matched ?? allowed[0] ?? null;
  }, [currentUser, db.subjects, generatedModul?.identitas.mapel, mapel]);

  const handleSaveGeneratedToArchive = async () => {
    if (!generatedModul) return;
    if (!permittedSubjectForSave) {
      onNotify('error', 'Akun ini belum memiliki mata pelajaran aktif untuk menyimpan ke arsip cloud.');
      return;
    }

    const { identitas, informasiUmum, komponenInti, lampiran } = generatedModul;
    const keyParts = parseKelasSemKey(identitas.kelasSem).split('_');
    const tingkat: '7' | '8' | '9' =
      keyParts[0] === '8' || keyParts[0] === '9' ? keyParts[0] : '7';
    const semester: 'Ganjil' | 'Genap' = keyParts[1] === 'Genap' ? 'Genap' : 'Ganjil';

    const mapModel = (raw: string): LearningModelType => {
      if (raw.includes('Project') || raw.includes('PjBL')) return 'Project-Based Learning (PjBL)';
      if (raw.includes('Discovery')) return 'Discovery Learning';
      if (raw.includes('Inquiry')) return 'Inquiry Learning';
      if (raw.includes('Cooperative')) return 'Cooperative Learning';
      return 'Problem-Based Learning (PBL)';
    };

    const pendahuluan = komponenInti.pertemuan
      .map((p) => `Pertemuan ${p.pertemuanKe} (${p.alokasiWaktu}):\n${p.pendahuluan}`)
      .join('\n\n')
      .slice(0, 3900);
    const inti = komponenInti.pertemuan
      .map((p) => `Pertemuan ${p.pertemuanKe} (${p.alokasiWaktu}):\n${p.kegiatanInti}`)
      .join('\n\n')
      .slice(0, 7900);
    const penutup = komponenInti.pertemuan
      .map((p) => `Pertemuan ${p.pertemuanKe} (${p.alokasiWaktu}):\n${p.penutup}`)
      .join('\n\n')
      .slice(0, 3900);

    const lkpdTugas = lampiran.lampiran2Lkpd.daftarSoal
      .map((s) => `${s.nomor}. ${s.pertanyaan} [${s.levelKognitif}]\nKunci: ${s.kunciJawaban}`)
      .join('\n\n')
      .slice(0, 7900);

    const rubrikPenilaian = lampiran.lampiran3Asesmen.asesmenFormatifRubrik
      .map(
        (r) =>
          `${r.aspekDpl} | 4: ${r.skor4SangatBaik} | 3: ${r.skor3Baik} | 2: ${r.skor2Cukup} | 1: ${r.skor1PerluBimbingan}`,
      )
      .join('\n')
      .slice(0, 5900);

    setSavingArchive(true);
    try {
      const savedId = await onSaveModule({
        ...(savedArchiveId ? { id: savedArchiveId } : {}),
        tingkat,
        fase: 'Fase D',
        subjectId: permittedSubjectForSave.id,
        subjectNama: identitas.mapel,
        semester,
        tahunAjaran: db.config.tahunAjaran || '2026/2027',
        alokasiJp: `${identitas.jmlPertemuan} Pertemuan (${identitas.jpPertemuan})`.slice(0, 78),
        modelPembelajaran: mapModel(identitas.metode),
        kompetensiAwal: informasiUmum.kompetensiAwal.slice(0, 1900),
        profilPelajarPancasila: identitas.dplList.slice(0, 8),
        saranaPrasarana: informasiUmum.saranaPrasarana.slice(0, 1900),
        targetPesertaDidik: informasiUmum.targetPesertaDidik.slice(0, 1900),
        topikMateri: identitas.materi.slice(0, 235),
        tujuanPembelajaran: komponenInti.tujuanPembelajaran.join('\n').slice(0, 1180) || identitas.materi,
        pemahamanBermakna: komponenInti.pemahamanBermakna.slice(0, 1900),
        pertanyaanPemantik: komponenInti.pertanyaanPemantik.slice(0, 10),
        kegiatanPendahuluan: pendahuluan || 'Pendahuluan pembelajaran.',
        kegiatanInti: inti || 'Kegiatan inti pembelajaran.',
        kegiatanPenutup: penutup || 'Penutup pembelajaran.',
        asesmenDiagnostik: lampiran.lampiran3Asesmen.asesmenDiagnostik.slice(0, 2900),
        asesmenFormatif: 'Rubrik observasi DPL skala 1-4.'.slice(0, 2900),
        asesmenSumatif: lampiran.lampiran3Asesmen.asesmenSumatifPenskoran.slice(0, 2900),
        rubrikPenilaian,
        kktpDeskripsi: komponenInti.kktp.join('\n').slice(0, 2900),
        lkpdJudul: lampiran.lampiran2Lkpd.judul.slice(0, 235),
        lkpdPetunjuk: lampiran.lampiran2Lkpd.petunjuk.slice(0, 2900),
        lkpdTugas,
        guruNama: identitas.namaGuru || currentUser.nama,
        guruNip: identitas.nipGuru || '',
      });
      setSavedArchiveId(savedId);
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
        subjectNameById: Object.fromEntries(db.subjects.map((s) => [s.id, s.nama])),
      }),
    [bankTpLocal, db.teachingModules, db.subjects],
  );

  const canModifyModule = (mod: TeachingModule) =>
    currentUser.role === 'kurikulum' ||
    mod.guruUid === currentUser.id ||
    mod.guruUid === currentUser.claimedUid;

  const currentKeyParts = parseKelasSemKey(kelasSem).split('_');

  return (
    <>
      <div className="space-y-5 no-print">
        {/* Header Banner menyesuaikan tema warna SiKurma (Teal - Cyan - Sky) */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-teal-700 via-cyan-700 to-sky-700 text-white p-5 sm:p-6 shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 w-52 h-52 rounded-full bg-white/10 blur-2xl"
          />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-100 mb-1">
                <BookMarked className="w-4 h-4" />
                <span>Kurikulum Merdeka SMP · Fase D (Kelas 7–9 Ganjil &amp; Genap)</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                Generator Prompt Modul Ajar Kurikulum Merdeka (SMP)
              </h1>
              <p className="text-xs sm:text-sm text-teal-50 mt-1">
                Database lengkap <strong>12 Mata Pelajaran</strong> terpisah otomatis{' '}
                <strong>Semester Ganjil &amp; Genap (Kelas 7–9)</strong>, biodata tersimpan
                otomatis ala Excel, opsi <strong>SSK</strong>, dan instruksi ekspor ke{' '}
                <strong>Word (.docx) &amp; PDF (.pdf)</strong>.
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
                <span>Membuat Modul</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('archive')}
                className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'archive'
                    ? 'bg-white text-teal-800 shadow-2xs'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Arsip ({modulesList.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Status Bar seperti pada file HTML */}
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Status Sistem: Skrip Aktif &amp; Siap Digunakan. Database 12 Mapel (Ganjil &amp;
              Genap) terhubung.
            </span>
          </div>
          <span className="text-[11px] font-medium text-emerald-800">
            Auto-save &amp; riwayat biodata aktif di browser (localStorage)
          </span>
        </div>

        {subTab === 'generator' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* KOLOM KIRI: INPUT FORM LENGKAP */}
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
              {/* 1. Identitas Sekolah & Pengesahan */}
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-slate-200 pb-2.5 mb-4">
                  <h2 className="font-display text-base font-bold text-teal-800">
                    1. Identitas Sekolah &amp; Pengesahan
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleFillFromSchoolConfig}
                      className="px-2.5 py-1 text-xs font-semibold rounded-md bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100 transition-colors"
                      title="Isi otomatis dari data sekolah & akun guru aktif"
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
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                <h2 className="font-display text-base font-bold text-teal-800 border-b-2 border-slate-200 pb-2 mb-4">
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
                        htmlFor="ma-kelasSem"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Kelas / Semester (Fase D)
                      </label>
                      <select
                        id="ma-kelasSem"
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
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <label
                        htmlFor="ma-materiSelect"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Pilih Materi Pokok Kurikulum Merdeka
                      </label>
                      <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[11px] font-bold">
                        Kelas {currentKeyParts[0]} • Semester {currentKeyParts[1]}
                      </span>
                    </div>
                    <select
                      id="ma-materiSelect"
                      value={materiSelect}
                      onChange={(e) => handleMateriSelectChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                        className="mt-2 w-full px-3 py-2 text-sm bg-white border border-teal-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                      />
                    )}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-slate-700">
                        Pilih &amp; Tentukan Tujuan Pembelajaran (TP)
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[11px] font-bold">
                        Centang TP yang Dipakai
                      </span>
                    </div>

                    <div
                      className={`p-3 rounded-lg border border-slate-300 bg-slate-50 transition-opacity ${
                        autoAiTp ? 'opacity-50 pointer-events-none' : 'opacity-100'
                      }`}
                    >
                      <p className="text-xs font-semibold text-teal-800 mb-2">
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
                                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
                              />
                              <span>{tpItem}</span>
                            </label>
                          );
                        })}
                      </div>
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
                      className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 ${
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
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* 3. Metode, SSK (Opsional), DPL & Spesifikasi LKPD */}
              <section>
                <h2 className="font-display text-base font-bold text-teal-800 border-b-2 border-slate-200 pb-2 mb-4">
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
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                              className="w-4 h-4 mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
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
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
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
                    onClick={handleGeneratePrompt}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-gradient-to-r from-teal-700 to-sky-700 hover:from-teal-800 hover:to-sky-800 rounded-xl shadow-sm transition-all"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Generate Prompt Modul Ajar</span>
                  </button>
                </div>
              </section>
            </div>

            {/* KOLOM KANAN: OUTPUT KOTAK PROMPT SIAP PAKAI */}
            <div
              ref={outputCardRef}
              className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-3 xl:sticky xl:top-20"
            >
              <h2 className="font-display text-base font-bold text-teal-800 border-b-2 border-slate-200 pb-2">
                4. Hasil Prompt Siap Pakai
              </h2>
              <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                Setelah prompt muncul di kotak hitam di bawah, klik{' '}
                <strong>Salin Prompt ke Clipboard</strong> (untuk ditempel ke Gemini / ChatGPT)
                atau <strong>Download Prompt (PDF)</strong>. Prompt sudah dilengkapi perintah ekspor
                Modul Ajar ke file <strong>Word (.docx) &amp; PDF (.pdf)</strong>.
              </p>

              <textarea
                ref={outputTextareaRef}
                readOnly
                value={outputPrompt}
                placeholder="Klik tombol 'Generate Prompt Modul Ajar' di sebelah kiri untuk melihat hasilnya..."
                className="w-full h-[540px] sm:h-[660px] font-mono text-xs sm:text-[13px] leading-relaxed bg-slate-900 text-slate-50 placeholder:text-slate-400 p-4 rounded-xl border border-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 resize-y"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCopyPrompt}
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

              {/* Opsi Lanjutkan ke Gemini AI setelah generate prompt */}
              <div
                className={`mt-2 p-3.5 rounded-xl border transition-all space-y-2.5 ${
                  outputPrompt.trim()
                    ? 'bg-gradient-to-br from-sky-50 via-teal-50 to-indigo-50 border-sky-300 shadow-2xs'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Wand2 className="w-3.5 h-3.5 text-sky-700" />
                      <span>Opsi Lanjutkan ke Gemini AI</span>
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Buka situs <strong>Gemini AI</strong> dengan prompt tersalin otomatis, atau
                      proses langsung di dalam aplikasi menjadi dokumen Word/PDF.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <a
                    href="https://gemini.google.com/app"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleOpenGeminiLink}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-2xs transition-colors text-center"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>Salin &amp; Buka Gemini AI</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleProcessWithAppGeminiAi()}
                    disabled={generatingFullAi}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-teal-900 bg-white border border-teal-300 hover:bg-teal-50 disabled:opacity-60 rounded-xl shadow-2xs transition-colors"
                  >
                    {generatingFullAi ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Menyusun Modul...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 shrink-0 text-teal-700" />
                        <span>Proses Langsung di Aplikasi</span>
                      </>
                    )}
                  </button>
                </div>

                {aiFullError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    {aiFullError}
                  </div>
                )}
              </div>
            </div>
          </div>

            {generatedModul && (
              <section
                ref={aiResultRef}
                className="bg-white border border-teal-200 rounded-2xl shadow-sm overflow-hidden"
              >
                <div className="px-5 py-4 bg-gradient-to-r from-teal-700 via-cyan-700 to-sky-700 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-100 mb-0.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Hasil Modul Ajar Lengkap — Gemini AI</span>
                    </div>
                    <h2 className="font-display text-base sm:text-lg font-bold truncate">
                      {generatedModul.identitas.mapel} · {generatedModul.identitas.materi}
                    </h2>
                    <p className="text-xs text-teal-50">
                      {generatedModul.identitas.kelasSem} · {generatedModul.identitas.jmlPertemuan}{' '}
                      Pertemuan ({generatedModul.identitas.jpPertemuan}) ·{' '}
                      {generatedModul.identitas.metode}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleDownloadGeneratedWord()}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-sky-900 bg-white hover:bg-sky-50 rounded-xl shadow-2xs transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-sky-700" />
                      <span>Download Word (.docx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadGeneratedPdf}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-2xs transition-colors"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveGeneratedToArchive()}
                      disabled={savingArchive || !permittedSubjectForSave}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl shadow-2xs transition-colors"
                      title={
                        !permittedSubjectForSave
                          ? 'Akun belum memiliki mata pelajaran aktif untuk arsip cloud'
                          : 'Simpan Modul Ajar ini ke Arsip Cloud'
                      }
                    >
                      {savingArchive ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {savingArchive
                          ? 'Menyimpan...'
                          : savedArchiveId
                            ? 'Tersimpan di Arsip'
                            : 'Simpan ke Arsip'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="p-5 sm:p-7 space-y-8 text-sm text-slate-800 leading-relaxed">
                  {/* 1. INFORMASI UMUM */}
                  <div className="space-y-4">
                    <div className="px-3.5 py-2 rounded-lg bg-slate-900 text-white font-display text-xs sm:text-sm font-bold tracking-wide uppercase">
                      1. Informasi Umum
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs sm:text-sm border-collapse">
                        <tbody className="divide-y divide-slate-200">
                          {[
                            ['Satuan Pendidikan', generatedModul.identitas.sekolah],
                            ['Nama Penyusun', `${generatedModul.identitas.namaGuru} (NIP. ${generatedModul.identitas.nipGuru || '-'})`],
                            ['Mata Pelajaran', generatedModul.identitas.mapel],
                            ['Fase / Kelas / Semester', generatedModul.identitas.kelasSem],
                            ['Materi Pokok / Topik', generatedModul.identitas.materi],
                            [
                              'Alokasi Waktu',
                              `${generatedModul.identitas.jmlPertemuan} Pertemuan (${generatedModul.identitas.jpPertemuan} per pertemuan)`,
                            ],
                            ['Model Pembelajaran', generatedModul.identitas.metode],
                            [
                              'Pendekatan',
                              'Pembelajaran Mendalam / Deep Learning (Mindful, Meaningful, Joyful)',
                            ],
                          ].map(([label, val]) => (
                            <tr key={label}>
                              <th className="w-48 sm:w-64 text-left px-3.5 py-2.5 bg-slate-50 font-semibold text-slate-700 align-top">
                                {label}
                              </th>
                              <td className="px-3.5 py-2.5 text-slate-900">{val || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          Kompetensi Awal
                        </h3>
                        <p className="text-xs sm:text-sm whitespace-pre-line">
                          {generatedModul.informasiUmum.kompetensiAwal}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          Sarana dan Prasarana
                        </h3>
                        <p className="text-xs sm:text-sm whitespace-pre-line">
                          {generatedModul.informasiUmum.saranaPrasarana}
                        </p>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                        Target Peserta Didik &amp; Strategi Diferensiasi
                      </h3>
                      <p className="text-xs sm:text-sm whitespace-pre-line">
                        {generatedModul.informasiUmum.targetPesertaDidik}
                      </p>
                    </div>

                    {generatedModul.informasiUmum.dimensiProfilLulusan.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          Dimensi Profil Lulusan (DPL)
                        </h3>
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-xs sm:text-sm border-collapse">
                            <thead className="bg-sky-50 text-slate-800">
                              <tr>
                                <th className="text-left px-3.5 py-2 border-b border-slate-200 w-56">
                                  Dimensi
                                </th>
                                <th className="text-left px-3.5 py-2 border-b border-slate-200">
                                  Indikator Perilaku yang Diamati
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {generatedModul.informasiUmum.dimensiProfilLulusan.map((d, i) => (
                                <tr key={`${d.dimensi}-${i}`}>
                                  <td className="px-3.5 py-2 font-semibold text-slate-800 align-top">
                                    {d.dimensi}
                                  </td>
                                  <td className="px-3.5 py-2 text-slate-700 whitespace-pre-line">
                                    {d.indikator}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 2. KOMPONEN INTI */}
                  <div className="space-y-4">
                    <div className="px-3.5 py-2 rounded-lg bg-slate-900 text-white font-display text-xs sm:text-sm font-bold tracking-wide uppercase">
                      2. Komponen Inti
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-teal-50/50 border border-teal-200 space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-900">
                          Tujuan Pembelajaran (TP)
                        </h3>
                        <ol className="list-decimal pl-4 space-y-1 text-xs sm:text-sm">
                          {generatedModul.komponenInti.tujuanPembelajaran.map((tp, i) => (
                            <li key={i}>{tp}</li>
                          ))}
                        </ol>
                      </div>
                      <div className="p-4 rounded-xl bg-cyan-50/50 border border-cyan-200 space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-cyan-900">
                          Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)
                        </h3>
                        <ol className="list-decimal pl-4 space-y-1 text-xs sm:text-sm">
                          {generatedModul.komponenInti.kktp.map((k, i) => (
                            <li key={i}>{k}</li>
                          ))}
                        </ol>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                        Pemahaman Bermakna
                      </h3>
                      <p className="text-xs sm:text-sm whitespace-pre-line">
                        {generatedModul.komponenInti.pemahamanBermakna}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                        Pertanyaan Pemantik
                      </h3>
                      <ol className="list-decimal pl-4 space-y-1 text-xs sm:text-sm">
                        {generatedModul.komponenInti.pertanyaanPemantik.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ol>
                    </div>

                    <div className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                        Kegiatan Pembelajaran ({generatedModul.komponenInti.pertemuan.length}{' '}
                        Pertemuan)
                      </h3>
                      {generatedModul.komponenInti.pertemuan.map((p) => (
                        <div
                          key={p.pertemuanKe}
                          className="border border-slate-200 rounded-xl overflow-hidden"
                        >
                          <div className="px-4 py-2.5 bg-teal-50 border-b border-teal-100 flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-xs sm:text-sm text-teal-900">
                              Pertemuan ke-{p.pertemuanKe}
                            </span>
                            <span className="text-xs font-semibold text-teal-700">
                              Alokasi: {p.alokasiWaktu}
                            </span>
                          </div>
                          <div className="p-4 space-y-3 text-xs sm:text-sm">
                            <div>
                              <p className="font-bold text-slate-800 mb-1">A. Pendahuluan</p>
                              <p className="whitespace-pre-line text-slate-700">{p.pendahuluan}</p>
                            </div>
                            <div className="pt-2 border-t border-slate-100">
                              <p className="font-bold text-slate-800 mb-1">
                                B. Kegiatan Inti ({generatedModul.identitas.metode})
                              </p>
                              <p className="whitespace-pre-line text-slate-700">{p.kegiatanInti}</p>
                            </div>
                            <div className="pt-2 border-t border-slate-100">
                              <p className="font-bold text-slate-800 mb-1">C. Penutup</p>
                              <p className="whitespace-pre-line text-slate-700">{p.penutup}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          Refleksi Peserta Didik
                        </h3>
                        <p className="text-xs sm:text-sm whitespace-pre-line">
                          {generatedModul.komponenInti.refleksiPesertaDidik}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          Refleksi Pendidik
                        </h3>
                        <p className="text-xs sm:text-sm whitespace-pre-line">
                          {generatedModul.komponenInti.refleksiPendidik}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 3. LAMPIRAN LENGKAP */}
                  <div className="space-y-4">
                    <div className="px-3.5 py-2 rounded-lg bg-slate-900 text-white font-display text-xs sm:text-sm font-bold tracking-wide uppercase">
                      3. Lampiran Lengkap (1–5)
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                        Lampiran 1: Bahan Bacaan Guru dan Peserta Didik
                      </h3>
                      <p className="text-xs sm:text-sm whitespace-pre-line">
                        {generatedModul.lampiran.lampiran1BahanBacaan}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          Lampiran 2: Lembar Kerja Peserta Didik (LKPD)
                        </h3>
                        <p className="font-bold text-sm sm:text-base text-slate-900 mt-1">
                          {generatedModul.lampiran.lampiran2Lkpd.judul}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          <strong>Tujuan:</strong> {generatedModul.lampiran.lampiran2Lkpd.tujuan}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5 whitespace-pre-line">
                          <strong>Petunjuk Kerja:</strong>{' '}
                          {generatedModul.lampiran.lampiran2Lkpd.petunjuk}
                        </p>
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-slate-200">
                        {generatedModul.lampiran.lampiran2Lkpd.daftarSoal.map((s) => (
                          <div
                            key={s.nomor}
                            className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs sm:text-sm"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-slate-900 whitespace-pre-line">
                                {s.nomor}. {s.pertanyaan}
                              </p>
                              <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 font-bold text-[11px] shrink-0">
                                {s.levelKognitif}
                              </span>
                            </div>
                            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5 whitespace-pre-line">
                              <strong>Kunci / Pembahasan:</strong> {s.kunciJawaban}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                        Lampiran 3: Instrumen Asesmen &amp; Rubrik Penilaian
                      </h3>
                      <div className="text-xs sm:text-sm space-y-1">
                        <p className="font-bold text-slate-800">Asesmen Diagnostik (Awal)</p>
                        <p className="whitespace-pre-line text-slate-700">
                          {generatedModul.lampiran.lampiran3Asesmen.asesmenDiagnostik}
                        </p>
                      </div>
                      {generatedModul.lampiran.lampiran3Asesmen.asesmenFormatifRubrik.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs sm:text-sm font-bold text-slate-800">
                            Rubrik Asesmen Formatif (Skala 1–4)
                          </p>
                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-xs border-collapse">
                              <thead className="bg-slate-100 text-slate-800">
                                <tr>
                                  <th className="text-left p-2.5 border-b border-slate-200">
                                    Aspek DPL
                                  </th>
                                  <th className="text-left p-2.5 border-b border-slate-200">
                                    4 (Sangat Baik)
                                  </th>
                                  <th className="text-left p-2.5 border-b border-slate-200">
                                    3 (Baik)
                                  </th>
                                  <th className="text-left p-2.5 border-b border-slate-200">
                                    2 (Cukup)
                                  </th>
                                  <th className="text-left p-2.5 border-b border-slate-200">
                                    1 (Perlu Bimbingan)
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {generatedModul.lampiran.lampiran3Asesmen.asesmenFormatifRubrik.map(
                                  (r, idx) => (
                                    <tr key={idx}>
                                      <td className="p-2.5 font-semibold align-top">
                                        {r.aspekDpl}
                                      </td>
                                      <td className="p-2.5 align-top">{r.skor4SangatBaik}</td>
                                      <td className="p-2.5 align-top">{r.skor3Baik}</td>
                                      <td className="p-2.5 align-top">{r.skor2Cukup}</td>
                                      <td className="p-2.5 align-top">{r.skor1PerluBimbingan}</td>
                                    </tr>
                                  ),
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                      <div className="text-xs sm:text-sm space-y-1">
                        <p className="font-bold text-slate-800">
                          Asesmen Sumatif &amp; Pedoman Penskoran
                        </p>
                        <p className="whitespace-pre-line text-slate-700">
                          {generatedModul.lampiran.lampiran3Asesmen.asesmenSumatifPenskoran}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          Lampiran 4: Pengayaan
                        </h3>
                        <p className="text-xs sm:text-sm whitespace-pre-line">
                          {generatedModul.lampiran.lampiran4PengayaanRemedial.pengayaan}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          Lampiran 4: Remedial
                        </h3>
                        <p className="text-xs sm:text-sm whitespace-pre-line">
                          {generatedModul.lampiran.lampiran4PengayaanRemedial.remedial}
                        </p>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">
                        Lampiran 5: Glosarium &amp; Daftar Pustaka
                      </h3>
                      {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.glosarium.length >
                        0 && (
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-slate-800">Glosarium</p>
                          <ul className="space-y-1 text-xs sm:text-sm">
                            {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.glosarium.map(
                              (g, idx) => (
                                <li key={idx}>
                                  <strong>{g.istilah}:</strong> {g.definisi}
                                </li>
                              ),
                            )}
                          </ul>
                        </div>
                      )}
                      {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.daftarPustaka
                        .length > 0 && (
                        <div className="space-y-1 pt-2 border-t border-slate-200">
                          <p className="text-xs font-bold text-slate-800">Daftar Pustaka</p>
                          <ol className="list-decimal pl-4 space-y-1 text-xs sm:text-sm">
                            {generatedModul.lampiran.lampiran5GlosariumDaftarPustaka.daftarPustaka.map(
                              (d, idx) => (
                                <li key={idx}>{d}</li>
                              ),
                            )}
                          </ol>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4. BLOK PENGESAHAN / TANDA TANGAN */}
                  <div className="pt-4 border-t border-slate-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 px-2 sm:px-6 text-xs sm:text-sm text-slate-900">
                      <div>
                        <p>Mengetahui,</p>
                        <p>Kepala {generatedModul.identitas.sekolah}</p>
                        <div className="h-16" />
                        <p className="font-bold underline">{generatedModul.identitas.namaKepsek}</p>
                        <p>NIP. {generatedModul.identitas.nipKepsek || '-'}</p>
                      </div>
                      <div>
                        <p>{generatedModul.identitas.tglBuat}</p>
                        <p>Guru Mata Pelajaran</p>
                        <div className="h-16" />
                        <p className="font-bold underline">{generatedModul.identitas.namaGuru}</p>
                        <p>NIP. {generatedModul.identitas.nipGuru || '-'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>
        ) : (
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
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>
              <select
                value={archiveSubjectFilter}
                onChange={(e) => setArchiveSubjectFilter(e.target.value)}
                className="min-h-[40px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600/20"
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
                  Arsip Modul Ajar yang sebelumnya pernah disimpan ke cloud sekolah akan muncul di
                  halaman ini.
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
                        <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 font-semibold border border-teal-200">
                          Kelas {mod.tingkat} · {mod.semester}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                          {mod.subjectNama}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 font-medium">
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
                          <span className="font-semibold text-teal-800">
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
                          className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap"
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
        )}
      </div>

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
            <KopSuratHeader
              config={db.config}
              compact
              extraLine={`Kelas ${printPreviewModule.tingkat} · Semester ${printPreviewModule.semester} · TA ${printPreviewModule.tahunAjaran}`}
            />
            <div className="text-center pb-2">
              <h1 className="text-base font-bold uppercase tracking-wide">
                MODUL AJAR KURIKULUM MERDEKA ({printPreviewModule.fase.toUpperCase()})
              </h1>
              <p className="text-xs font-semibold text-slate-700 mt-0.5">
                {printPreviewModule.subjectNama} · {printPreviewModule.topikMateri}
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
        message="Hapus semua biodata dan riwayat saran ketik yang tersimpan?"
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
