import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BookMarked,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileDown,
  FileText,
  Layers,
  Loader2,
  Plus,
  Printer,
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
import { generateModulAjarAi } from '../utils/aiClient.ts';
import { formatNipLabel, formatPrintDateDMY } from '../utils/calculations.ts';
import { exportModulAjarPDF, exportModulAjarWord } from '../utils/modulAjarExport.ts';
import {
  buildMasterTeacherOptions,
  inferUserNip,
  normalizeNipValue,
  normalizeTeacherName,
} from '../utils/teacherDirectory.ts';
import {
  getAllowedClassesForUserSubject,
  getAllowedSubjectsForUser,
} from '../utils/teachingAssignments.ts';
import {
  getMergedTpBankOptions,
  loadBankTpFromStorage,
  normalizeTingkatDigit,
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

const LEARNING_MODELS: LearningModelType[] = [
  'Problem-Based Learning (PBL)',
  'Project-Based Learning (PjBL)',
  'Discovery Learning',
  'Inquiry Learning',
  'Cooperative Learning',
];

const JP_PRESETS = [
  '2 x 40 Menit (2 JP)',
  '3 x 40 Menit (3 JP)',
  '4 x 40 Menit (2 Pertemuan)',
  '6 x 40 Menit (3 Pertemuan)',
];

const DIMENSI_PROFIL_LULUSAN = [
  'Keimanan & Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi',
] as const;

const PRINSIP_PEMBELAJARAN_MENDALAM = [
  'Berkesadaran (Mindful)',
  'Bermakna (Meaningful)',
  'Menggembirakan (Joyful)',
] as const;

interface ModuleDraft {
  id?: string;
  tingkat: '7' | '8' | '9';
  subjectId: string;
  alokasiJp: string;
  modelPembelajaran: LearningModelType;
  kompetensiAwal: string;
  profilText: string;
  saranaPrasarana: string;
  targetPesertaDidik: string;
  topikMateri: string;
  tujuanPembelajaran: string;
  pemahamanBermakna: string;
  pemantikText: string;
  kegiatanPendahuluan: string;
  kegiatanInti: string;
  kegiatanPenutup: string;
  asesmenDiagnostik: string;
  asesmenFormatif: string;
  asesmenSumatif: string;
  rubrikPenilaian: string;
  kktpDeskripsi: string;
  lkpdJudul: string;
  lkpdPetunjuk: string;
  lkpdTugas: string;
  guruNama: string;
  guruNip: string;
}

function createEmptyDraft(
  subjectId: string,
  tingkat: '7' | '8' | '9' = '7',
  defaultGuruNama = '',
  defaultGuruNip = '',
): ModuleDraft {
  return {
    tingkat,
    subjectId,
    alokasiJp: '2 x 40 Menit (2 JP)',
    modelPembelajaran: 'Problem-Based Learning (PBL)',
    kompetensiAwal: '',
    profilText: 'Penalaran Kritis\nKreativitas\nKolaborasi',
    saranaPrasarana:
      'Sarana: Buku Paket Kurikulum Merdeka, LKPD, Papan Tulis, Proyektor.\nLingkungan Belajar: Ruang kelas kolaboratif, aman, nyaman, dan saling menghargai.\nPemanfaatan Digital: Presentasi interaktif / kuis daring / video kontekstual.',
    targetPesertaDidik:
      'Peserta didik reguler/tipikal dengan diferensiasi konten, proses, dan produk serta kemitraan belajar antarteman sebaya dan orang tua.',
    topikMateri: '',
    tujuanPembelajaran: '',
    pemahamanBermakna: '',
    pemantikText: '',
    kegiatanPendahuluan: '',
    kegiatanInti: '',
    kegiatanPenutup: '',
    asesmenDiagnostik: '',
    asesmenFormatif: '',
    asesmenSumatif: '',
    rubrikPenilaian: '',
    kktpDeskripsi: '',
    lkpdJudul: '',
    lkpdPetunjuk: '',
    lkpdTugas: '',
    guruNama: defaultGuruNama,
    guruNip: defaultGuruNip,
  };
}

function splitLines(raw: string, maxItems: number, maxLen: number): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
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
  const allowedSubjects = useMemo(
    () => getAllowedSubjectsForUser(currentUser, db.subjects),
    [currentUser, db.subjects],
  );

  const subjectNameById = useMemo(
    () => Object.fromEntries(db.subjects.map((s) => [s.id, s.nama])),
    [db.subjects],
  );

  const defaultSubjectId =
    allowedSubjects.find((s) => s.id === selectedSubjectId)?.id ??
    allowedSubjects[0]?.id ??
    '';

  const inferDefaultTingkat = (sid: string): '7' | '8' | '9' => {
    if (!sid) return '7';
    const clsList = getAllowedClassesForUserSubject(currentUser, db.classes, sid);
    if (clsList.length > 0) {
      return normalizeTingkatDigit(clsList[0].tingkat);
    }
    return '7';
  };

  const teacherOptions = useMemo(() => {
    const master = buildMasterTeacherOptions(db);
    const currentKey = normalizeTeacherName(currentUser.nama);
    if (currentKey && !master.some((t) => t.key === currentKey)) {
      return [
        {
          key: currentKey,
          nama: currentUser.nama.trim(),
          nip: inferUserNip(currentUser, db),
          badge: currentUser.role === 'kurikulum' ? 'Kurikulum' : 'Akun Guru',
          userId: currentUser.id,
          subjectIds: [...(currentUser.subjectIds ?? [])],
          waliClassId: currentUser.waliClassId ?? '',
        },
        ...master,
      ];
    }
    return master;
  }, [db, currentUser]);

  const defaultGuruNama =
    (currentUser.nama ||
      allowedSubjects.find((s) => s.id === defaultSubjectId)?.guruPengampu ||
      teacherOptions[0]?.nama ||
      '').trim();
  const defaultGuruNip =
    inferUserNip(currentUser, db) ||
    normalizeNipValue(
      teacherOptions.find((t) => t.key === normalizeTeacherName(defaultGuruNama))?.nip ??
        allowedSubjects.find((s) => s.id === defaultSubjectId)?.nipGuru,
    );

  const [subTab, setSubTab] = useState<'editor' | 'archive' | 'cp_tp'>('editor');
  const [draft, setDraft] = useState<ModuleDraft>(() =>
    createEmptyDraft(
      defaultSubjectId,
      inferDefaultTingkat(defaultSubjectId),
      defaultGuruNama,
      defaultGuruNip,
    ),
  );
  const [customJpMode, setCustomJpMode] = useState(false);
  const [customGuruMode, setCustomGuruMode] = useState(false);
  const [deepLearningEnabled, setDeepLearningEnabled] = useState(true);
  const [selectedDimensi, setSelectedDimensi] = useState<string[]>([
    'Penalaran Kritis',
    'Kreativitas',
    'Kolaborasi',
  ]);
  const [selectedPrinsip, setSelectedPrinsip] = useState<string[]>([
    ...PRINSIP_PEMBELAJARAN_MENDALAM,
  ]);
  const [showDeepFramework, setShowDeepFramework] = useState(false);
  const [kemitraanHint, setKemitraanHint] = useState('');
  const [lingkunganHint, setLingkunganHint] = useState('');
  const [digitalHint, setDigitalHint] = useState('');

  const [bankTpLocal, setBankTpLocal] = useState<BankTpItem[]>(() =>
    loadBankTpFromStorage(),
  );
  const [selectedBankTpId, setSelectedBankTpId] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const topikInputRef = useRef<HTMLInputElement>(null);

  const [archiveFilterTingkat, setArchiveFilterTingkat] = useState<'ALL' | '7' | '8' | '9'>('ALL');
  const [archiveFilterSubject, setArchiveFilterSubject] = useState<string>('ALL');
  const [archiveSearch, setArchiveSearch] = useState('');

  const [printPreviewModule, setPrintPreviewModule] = useState<Omit<
    TeachingModule,
    'id' | 'guruUid' | 'createdAt' | 'updatedAt'
  > | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TeachingModule | null>(null);

  useEffect(() => {
    if (allowedSubjects.length === 0) {
      if (draft.subjectId !== '') {
        setDraft((prev) => ({ ...prev, subjectId: '' }));
      }
      return;
    }
    const isAllowed = allowedSubjects.some((s) => s.id === draft.subjectId);
    if (!isAllowed && defaultSubjectId) {
      const nextTingkat = inferDefaultTingkat(defaultSubjectId);
      setDraft((prev) => ({
        ...prev,
        subjectId: defaultSubjectId,
        tingkat: nextTingkat,
      }));
    }
  }, [allowedSubjects, defaultSubjectId, draft.subjectId, currentUser, db.classes]);

  const activeSubject =
    allowedSubjects.find((s) => s.id === draft.subjectId) ?? allowedSubjects[0];

  const mergedTpOptions = useMemo(
    () =>
      getMergedTpBankOptions({
        localItems: bankTpLocal,
        teachingModules: db.teachingModules ?? [],
        subjectCurriculums: db.subjectCurriculums,
        subjectNameById,
        subjectId: draft.subjectId || undefined,
        tingkat: draft.tingkat,
      }),
    [
      bankTpLocal,
      db.teachingModules,
      db.subjectCurriculums,
      subjectNameById,
      draft.subjectId,
      draft.tingkat,
    ],
  );

  const allBankTpOptions = useMemo(
    () =>
      getMergedTpBankOptions({
        localItems: bankTpLocal,
        teachingModules: db.teachingModules ?? [],
        subjectCurriculums: db.subjectCurriculums,
        subjectNameById,
      }),
    [bankTpLocal, db.teachingModules, db.subjectCurriculums, subjectNameById],
  );

  const modulesList = useMemo(() => {
    const raw = db.teachingModules ?? [];
    const allowedSet = new Set(allowedSubjects.map((s) => s.id));
    return raw.filter((mod) => {
      if (currentUser.role === 'guru' && !allowedSet.has(mod.subjectId)) {
        return false;
      }
      if (archiveFilterTingkat !== 'ALL' && mod.tingkat !== archiveFilterTingkat) {
        return false;
      }
      if (archiveFilterSubject !== 'ALL' && mod.subjectId !== archiveFilterSubject) {
        return false;
      }
      if (archiveSearch.trim()) {
        const q = archiveSearch.trim().toLowerCase();
        const hay = `${mod.topikMateri} ${mod.tujuanPembelajaran} ${mod.subjectNama} ${mod.modelPembelajaran} ${mod.guruNama}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    allowedSubjects,
    archiveFilterSubject,
    archiveFilterTingkat,
    archiveSearch,
    currentUser.role,
    db.teachingModules,
  ]);

  const buildModuleSnapshot = (): Omit<
    TeachingModule,
    'id' | 'guruUid' | 'createdAt' | 'updatedAt'
  > => {
    const sub = activeSubject;
    const guruNama =
      (draft.guruNama || currentUser.nama || sub?.guruPengampu || 'Guru Mata Pelajaran').trim();
    const guruNip = draft.guruNama.trim()
      ? normalizeNipValue(draft.guruNip)
      : normalizeNipValue(currentUser.nip || sub?.nipGuru);
    return {
      tingkat: draft.tingkat,
      fase: 'Fase D',
      subjectId: sub?.id ?? draft.subjectId,
      subjectNama: sub?.nama ?? 'Mata Pelajaran',
      semester: db.config.semester,
      tahunAjaran: db.config.tahunAjaran,
      alokasiJp: draft.alokasiJp.trim() || '2 x 40 Menit (2 JP)',
      modelPembelajaran: draft.modelPembelajaran,
      kompetensiAwal: draft.kompetensiAwal.trim(),
      profilPelajarPancasila: splitLines(draft.profilText, 8, 120),
      saranaPrasarana: draft.saranaPrasarana.trim(),
      targetPesertaDidik: draft.targetPesertaDidik.trim(),
      topikMateri: draft.topikMateri.trim(),
      tujuanPembelajaran: draft.tujuanPembelajaran.trim(),
      pemahamanBermakna: draft.pemahamanBermakna.trim(),
      pertanyaanPemantik: splitLines(draft.pemantikText, 10, 400),
      kegiatanPendahuluan: draft.kegiatanPendahuluan.trim(),
      kegiatanInti: draft.kegiatanInti.trim(),
      kegiatanPenutup: draft.kegiatanPenutup.trim(),
      asesmenDiagnostik: draft.asesmenDiagnostik.trim(),
      asesmenFormatif: draft.asesmenFormatif.trim(),
      asesmenSumatif: draft.asesmenSumatif.trim(),
      rubrikPenilaian: draft.rubrikPenilaian.trim(),
      kktpDeskripsi: draft.kktpDeskripsi.trim(),
      lkpdJudul: draft.lkpdJudul.trim() || draft.topikMateri.trim(),
      lkpdPetunjuk: draft.lkpdPetunjuk.trim(),
      lkpdTugas: draft.lkpdTugas.trim(),
      guruNama,
      guruNip,
    };
  };

  const handleSelectBankTp = (tpId: string) => {
    setSelectedBankTpId(tpId);
    setAiError(null);
    const chosen = mergedTpOptions.find((item) => item.id === tpId);
    if (!chosen) return;
    const firstVar = chosen.kegiatanVariasi[0];
    setDraft((prev) => ({
      ...prev,
      topikMateri: chosen.materi,
      tujuanPembelajaran: chosen.tp,
      kegiatanPendahuluan: prev.kegiatanPendahuluan || firstVar?.pendahuluan || '',
      kegiatanInti: prev.kegiatanInti || firstVar?.inti || '',
      kegiatanPenutup: prev.kegiatanPenutup || firstVar?.penutup || '',
    }));
    onNotify('info', 'Topik dan Tujuan Pembelajaran diisikan dari Bank TP Fase D.');
  };

  const handleGenerateAi = async () => {
    setAiError(null);
    if (!activeSubject) {
      const msg =
        allowedSubjects.length === 0
          ? 'Akun guru ini belum memiliki penugasan mata pelajaran di Master Data. Hubungi Waka Kurikulum untuk mengatur mata pelajaran & kelas Anda.'
          : 'Pilih mata pelajaran terlebih dahulu.';
      setAiError(msg);
      onNotify('error', msg);
      return;
    }
    if (!draft.topikMateri.trim()) {
      const msg =
        'Isi Topik / Materi Pokok terlebih dahulu atau pilih salah satu dari Bank TP Fase D.';
      setAiError(msg);
      onNotify('error', msg);
      topikInputRef.current?.focus();
      return;
    }

    setGeneratingAi(true);
    try {
      const modul = await generateModulAjarAi({
        tingkatKelas: draft.tingkat,
        subjectName: activeSubject.nama,
        topik: draft.topikMateri.trim(),
        tp: draft.tujuanPembelajaran.trim() || undefined,
        alokasiJp: draft.alokasiJp.trim() || '2 x 40 Menit (2 JP)',
        modelPembelajaran: draft.modelPembelajaran,
        semester: db.config.semester,
        tahunAjaran: db.config.tahunAjaran,
        namaSekolah: db.config.namaSekolah,
        kktp: activeSubject.kktp,
        pembelajaranMendalam: deepLearningEnabled,
        dimensiProfilLulusan: deepLearningEnabled ? selectedDimensi : undefined,
        prinsipMendalam: deepLearningEnabled ? selectedPrinsip : undefined,
        kemitraanPembelajaran: deepLearningEnabled ? kemitraanHint.trim() || undefined : undefined,
        lingkunganPembelajaran: deepLearningEnabled ? lingkunganHint.trim() || undefined : undefined,
        pemanfaatanDigital: deepLearningEnabled ? digitalHint.trim() || undefined : undefined,
      });

      setDraft((prev) => ({
        ...prev,
        kompetensiAwal: modul.kompetensiAwal || prev.kompetensiAwal,
        profilText:
          modul.profilPelajarPancasila.length > 0
            ? modul.profilPelajarPancasila.join('\n')
            : prev.profilText,
        saranaPrasarana: modul.saranaPrasarana || prev.saranaPrasarana,
        targetPesertaDidik: modul.targetPesertaDidik || prev.targetPesertaDidik,
        topikMateri: modul.topikMateri || prev.topikMateri,
        tujuanPembelajaran: modul.tujuanPembelajaran || prev.tujuanPembelajaran,
        pemahamanBermakna: modul.pemahamanBermakna || prev.pemahamanBermakna,
        pemantikText:
          modul.pertanyaanPemantik.length > 0
            ? modul.pertanyaanPemantik.join('\n')
            : prev.pemantikText,
        kegiatanPendahuluan: modul.kegiatanPendahuluan || prev.kegiatanPendahuluan,
        kegiatanInti: modul.kegiatanInti || prev.kegiatanInti,
        kegiatanPenutup: modul.kegiatanPenutup || prev.kegiatanPenutup,
        asesmenDiagnostik: modul.asesmenDiagnostik || prev.asesmenDiagnostik,
        asesmenFormatif: modul.asesmenFormatif || prev.asesmenFormatif,
        asesmenSumatif: modul.asesmenSumatif || prev.asesmenSumatif,
        rubrikPenilaian: modul.rubrikPenilaian || prev.rubrikPenilaian,
        kktpDeskripsi: modul.kktpDeskripsi || prev.kktpDeskripsi,
        lkpdJudul: modul.lkpdJudul || modul.topikMateri || prev.topikMateri,
        lkpdPetunjuk: modul.lkpdPetunjuk || prev.lkpdPetunjuk,
        lkpdTugas: modul.lkpdTugas || prev.lkpdTugas,
      }));

      onNotify(
        'success',
        'Modul Ajar lengkap standar Kurikulum Merdeka berhasil disusun. Anda dapat mengedit langsung lalu simpan ke arsip.',
      );
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Gagal menyusun Modul Ajar dengan AI.';
      setAiError(errMsg);
      onNotify('error', errMsg);
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSaveToArchive = async () => {
    if (!activeSubject) {
      onNotify(
        'error',
        'Akun guru Anda belum memiliki mata pelajaran yang ditugaskan untuk menyimpan Modul Ajar.',
      );
      return;
    }
    const snap = buildModuleSnapshot();
    if (!snap.topikMateri) {
      onNotify('error', 'Topik / Materi Pokok wajib diisi sebelum menyimpan.');
      return;
    }
    if (!snap.tujuanPembelajaran) {
      onNotify('error', 'Tujuan Pembelajaran (Fase D) wajib diisi.');
      return;
    }
    if (!snap.kegiatanPendahuluan || !snap.kegiatanInti || !snap.kegiatanPenutup) {
      onNotify(
        'error',
        'Bagian Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup) wajib diisi.',
      );
      return;
    }

    setSaving(true);
    try {
      const savedId = await onSaveModule({
        ...(draft.id ? { id: draft.id } : {}),
        tingkat: snap.tingkat,
        fase: snap.fase,
        subjectId: snap.subjectId,
        subjectNama: snap.subjectNama,
        semester: snap.semester,
        tahunAjaran: snap.tahunAjaran,
        alokasiJp: snap.alokasiJp,
        modelPembelajaran: snap.modelPembelajaran,
        kompetensiAwal: snap.kompetensiAwal,
        profilPelajarPancasila: snap.profilPelajarPancasila,
        saranaPrasarana: snap.saranaPrasarana,
        targetPesertaDidik: snap.targetPesertaDidik,
        topikMateri: snap.topikMateri,
        tujuanPembelajaran: snap.tujuanPembelajaran,
        pemahamanBermakna: snap.pemahamanBermakna,
        pertanyaanPemantik: snap.pertanyaanPemantik,
        kegiatanPendahuluan: snap.kegiatanPendahuluan,
        kegiatanInti: snap.kegiatanInti,
        kegiatanPenutup: snap.kegiatanPenutup,
        asesmenDiagnostik: snap.asesmenDiagnostik,
        asesmenFormatif: snap.asesmenFormatif,
        asesmenSumatif: snap.asesmenSumatif,
        rubrikPenilaian: snap.rubrikPenilaian,
        kktpDeskripsi: snap.kktpDeskripsi,
        lkpdJudul: snap.lkpdJudul,
        lkpdPetunjuk: snap.lkpdPetunjuk,
        lkpdTugas: snap.lkpdTugas,
        guruNama: snap.guruNama,
        guruNip: snap.guruNip,
      });
      setDraft((prev) => ({ ...prev, id: savedId }));

      const updatedBank = upsertModulAjarToTpBank({
        tingkat: snap.tingkat,
        subjectId: snap.subjectId,
        subjectNama: snap.subjectNama,
        semester: snap.semester,
        topikMateri: snap.topikMateri,
        tujuanPembelajaran: snap.tujuanPembelajaran,
        kegiatanPendahuluan: snap.kegiatanPendahuluan,
        kegiatanInti: snap.kegiatanInti,
        kegiatanPenutup: snap.kegiatanPenutup,
        modelPembelajaran: snap.modelPembelajaran,
      });
      setBankTpLocal(updatedBank);
    } catch {
      // Errors handled cleanly via runMutation toast
    } finally {
      setSaving(false);
    }
  };

  const handleLoadArchivedModule = (mod: TeachingModule) => {
    setDraft({
      id: mod.id,
      tingkat: mod.tingkat,
      subjectId: mod.subjectId,
      alokasiJp: mod.alokasiJp,
      modelPembelajaran: mod.modelPembelajaran,
      kompetensiAwal: mod.kompetensiAwal,
      profilText: mod.profilPelajarPancasila.join('\n'),
      saranaPrasarana: mod.saranaPrasarana,
      targetPesertaDidik: mod.targetPesertaDidik,
      topikMateri: mod.topikMateri,
      tujuanPembelajaran: mod.tujuanPembelajaran,
      pemahamanBermakna: mod.pemahamanBermakna,
      pemantikText: mod.pertanyaanPemantik.join('\n'),
      kegiatanPendahuluan: mod.kegiatanPendahuluan,
      kegiatanInti: mod.kegiatanInti,
      kegiatanPenutup: mod.kegiatanPenutup,
      asesmenDiagnostik: mod.asesmenDiagnostik,
      asesmenFormatif: mod.asesmenFormatif,
      asesmenSumatif: mod.asesmenSumatif,
      rubrikPenilaian: mod.rubrikPenilaian,
      kktpDeskripsi: mod.kktpDeskripsi,
      lkpdJudul: mod.lkpdJudul,
      lkpdPetunjuk: mod.lkpdPetunjuk,
      lkpdTugas: mod.lkpdTugas,
      guruNama: mod.guruNama || defaultGuruNama,
      guruNip: mod.guruNip || '',
    });
    const modTeacherKey = normalizeTeacherName(mod.guruNama);
    setCustomGuruMode(
      Boolean(modTeacherKey) && !teacherOptions.some((t) => t.key === modTeacherKey),
    );
    setCustomJpMode(!JP_PRESETS.includes(mod.alokasiJp));
    onChangeSubject(mod.subjectId);
    setSubTab('editor');
    onNotify('info', `Membuka Modul Ajar "${mod.topikMateri}" untuk diedit.`);
  };

  const handleDeleteBankItem = (item: BankTpItem) => {
    if (item.source === 'modul_ajar' && item.id.startsWith('mod-')) {
      onNotify(
        'info',
        'Item ini berasal dari Arsip Modul Ajar. Hapus arsip modul jika ingin menghilangkannya.',
      );
      return;
    }
    const next = removeBankTpItemFromStorage(item.id);
    setBankTpLocal(next);
    onNotify('success', 'Entri Bank TP Fase D dihapus dari penyimpanan lokal.');
  };

  const canModifyModule = (mod: TeachingModule) =>
    currentUser.role === 'kurikulum' ||
    mod.guruUid === currentUser.id ||
    mod.guruUid === currentUser.claimedUid;

  const validateForExport = () => {
    const snap = buildModuleSnapshot();
    if (!snap.topikMateri || !snap.tujuanPembelajaran || !snap.kegiatanInti) {
      onNotify(
        'error',
        'Lengkapi minimal Topik/Materi, Tujuan Pembelajaran, dan Kegiatan Pembelajaran sebelum mencetak/ekspor.',
      );
      return null;
    }
    return snap;
  };

  return (
    <>
      <div className="space-y-6 no-print">
        {/* Hero Header */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-700 via-violet-700 to-purple-700 text-white p-5 sm:p-6 shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 w-52 h-52 rounded-full bg-white/10 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-28 -bottom-16 w-48 h-48 rounded-full bg-amber-300/15 blur-2xl"
          />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-indigo-100 text-xs font-medium mb-1">
                <BookMarked className="w-4 h-4" />
                <span>Kurikulum Merdeka SMP · Fase D (Kelas VII, VIII, IX)</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                Generator Modul Ajar SMP &amp; LKPD Siap Pakai
              </h1>
              <p className="text-xs sm:text-sm text-indigo-100 mt-1">
                Susun modul ajar lengkap dengan sintaks model pembelajaran, asesmen, KKTP, dan LKPD otomatis lalu sinkronkan TP ke Jurnal Harian.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex p-1 rounded-xl bg-white/15 border border-white/25 backdrop-blur-xs">
                <button
                  type="button"
                  onClick={() => setSubTab('editor')}
                  className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    subTab === 'editor'
                      ? 'bg-white text-indigo-800 shadow-2xs'
                      : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Susun Modul</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('archive')}
                  className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    subTab === 'archive'
                      ? 'bg-white text-indigo-800 shadow-2xs'
                      : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Arsip &amp; Bank TP ({modulesList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('cp_tp')}
                  className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    subTab === 'cp_tp'
                      ? 'bg-white text-indigo-800 shadow-2xs'
                      : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Bank CP &amp; TP Cloud</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDraft(
                    createEmptyDraft(
                      defaultSubjectId,
                      inferDefaultTingkat(defaultSubjectId),
                      defaultGuruNama,
                      defaultGuruNip,
                    ),
                  );
                  setSelectedBankTpId('');
                  setAiError(null);
                  setCustomJpMode(false);
                  setCustomGuruMode(false);
                  setSubTab('editor');
                }}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-indigo-800 bg-white hover:bg-indigo-50 rounded-xl shadow-xs transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Modul Baru</span>
              </button>
            </div>
          </div>
        </div>

        {subTab === 'editor' ? (
          <div className="space-y-6">
            {/* Step 1: Parameter & AI Generator Box */}
            <section className="bg-white border border-indigo-200/90 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-indigo-50/90 to-violet-50/60 border-b border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Identitas Modul &amp; Penyusunan Otomatis (AI)
                    </h2>
                    <p className="text-xs text-slate-600">
                      Pilih tingkat kelas Fase D, mata pelajaran, model pembelajaran, lalu isi topik atau ambil dari Bank TP Fase D.
                    </p>
                  </div>
                </div>
                {draft.id && (
                  <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg self-start sm:self-auto">
                    Mengedit Arsip Modul
                  </span>
                )}
              </div>

              <div className="p-4 sm:p-6 space-y-4">
                {currentUser.role === 'guru' && allowedSubjects.length === 0 && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900"
                  >
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Belum ada mata pelajaran yang ditugaskan untuk akun guru Anda.
                      </p>
                      <p className="text-amber-800 mt-0.5">
                        Hubungi Admin / Waka Kurikulum untuk memilih kelas &amp; mata pelajaran Anda di menu Master Data → Akun Pengguna agar fitur generator Modul Ajar aktif.
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tingkat Fase D (SMP)
                    </label>
                    <select
                      value={draft.tingkat}
                      onChange={(e) => {
                        const val = e.target.value as '7' | '8' | '9';
                        setDraft((prev) => ({ ...prev, tingkat: val }));
                        setSelectedBankTpId('');
                      }}
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="7">Kelas VII (Fase D)</option>
                      <option value="8">Kelas VIII (Fase D)</option>
                      <option value="9">Kelas IX (Fase D)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mata Pelajaran
                    </label>
                    <select
                      value={activeSubject?.id ?? ''}
                      disabled={allowedSubjects.length === 0}
                      onChange={(e) => {
                        const sid = e.target.value;
                        const allowedCls = getAllowedClassesForUserSubject(
                          currentUser,
                          db.classes,
                          sid,
                        );
                        const allowedDigits = new Set(
                          allowedCls.map((c) => normalizeTingkatDigit(c.tingkat)),
                        );
                        setDraft((prev) => ({
                          ...prev,
                          subjectId: sid,
                          tingkat:
                            allowedDigits.size > 0 && !allowedDigits.has(prev.tingkat)
                              ? normalizeTingkatDigit(allowedCls[0].tingkat)
                              : prev.tingkat,
                        }));
                        onChangeSubject(sid);
                        setSelectedBankTpId('');
                        setAiError(null);
                      }}
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                    >
                      {allowedSubjects.length === 0 ? (
                        <option value="">-- Belum ada mata pelajaran --</option>
                      ) : (
                        allowedSubjects.map((sub) => (
                          <option key={sub.id} value={sub.id}>
                            {sub.nama} (KKTP {sub.kktp})
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Alokasi Waktu (JP)
                    </label>
                    {!customJpMode ? (
                      <select
                        value={JP_PRESETS.includes(draft.alokasiJp) ? draft.alokasiJp : '__custom__'}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setCustomJpMode(true);
                          } else {
                            setDraft((prev) => ({ ...prev, alokasiJp: e.target.value }));
                          }
                        }}
                        className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {JP_PRESETS.map((jp) => (
                          <option key={jp} value={jp}>
                            {jp}
                          </option>
                        ))}
                        <option value="__custom__">Ketik manual alokasi JP...</option>
                      </select>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draft.alokasiJp}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, alokasiJp: e.target.value }))
                          }
                          placeholder="Misal: 5 x 40 Menit (2 Pertemuan)"
                          className="flex-1 min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setCustomJpMode(false);
                            setDraft((prev) => ({ ...prev, alokasiJp: JP_PRESETS[0] }));
                          }}
                          className="px-2.5 py-2 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                        >
                          Preset
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Model Pembelajaran
                    </label>
                    <select
                      value={draft.modelPembelajaran}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          modelPembelajaran: e.target.value as LearningModelType,
                        }))
                      }
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {LEARNING_MODELS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Bank TP Picker + Topic */}
                <div className="p-3.5 sm:p-4 rounded-xl bg-violet-50/60 border border-violet-200/80 space-y-3">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-violet-900 mb-1">
                        Ambil Topik / TP dari Bank TP Fase D ({mergedTpOptions.length} tersedia)
                      </label>
                      <select
                        value={selectedBankTpId}
                        onChange={(e) => handleSelectBankTp(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-violet-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500"
                      >
                        <option value="">
                          {mergedTpOptions.length > 0
                            ? '-- Pilih dari Bank TP (opsional) atau ketik topik manual --'
                            : '-- Belum ada Bank TP untuk Kelas & Mapel ini --'}
                        </option>
                        {mergedTpOptions.map((item) => (
                          <option key={item.id} value={item.id}>
                            [{item.source === 'modul_ajar' ? 'Modul' : item.kodeTp ? `Cloud ${item.kodeTp}` : 'Bank TP'}] {item.materi} —{' '}
                            {item.tp.slice(0, 80)}
                            {item.tp.length > 80 ? '...' : ''}
                          </option>
                        ))}
                      </select>
                      {mergedTpOptions.length === 0 && activeSubject && (
                        <button
                          type="button"
                          onClick={() => setSubTab('cp_tp')}
                          className="mt-1.5 text-[11px] font-semibold text-violet-700 hover:text-violet-900 underline underline-offset-2"
                        >
                          Belum ada TP tersimpan untuk Kelas {draft.tingkat}? Buka Bank CP &amp; TP Cloud →
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Topik / Materi Pokok <span className="text-rose-600">*</span>
                      </label>
                      <input
                        ref={topikInputRef}
                        type="text"
                        value={draft.topikMateri}
                        onChange={(e) => {
                          setAiError(null);
                          setDraft((prev) => ({ ...prev, topikMateri: e.target.value }));
                        }}
                        placeholder="Contoh: Persamaan Linear Satu Variabel / Teks Prosedur"
                        className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="pt-1 border-t border-violet-200/70 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Guru Penyusun Modul Ajar
                        </label>
                        {!customGuruMode ? (
                          <select
                            value={
                              teacherOptions.find(
                                (t) => t.key === normalizeTeacherName(draft.guruNama),
                              )?.key ?? '__manual__'
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '__manual__') {
                                setCustomGuruMode(true);
                                return;
                              }
                              const chosen = teacherOptions.find((t) => t.key === val);
                              if (chosen) {
                                setDraft((prev) => ({
                                  ...prev,
                                  guruNama: chosen.nama,
                                  guruNip: chosen.nip,
                                }));
                              }
                            }}
                            className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            {teacherOptions.map((t) => (
                              <option key={t.key} value={t.key}>
                                {t.nama}
                                {t.nip ? ` (NIP ${t.nip})` : ''} · {t.badge}
                              </option>
                            ))}
                            <option value="__manual__">Ketik manual nama &amp; NIP guru...</option>
                          </select>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={draft.guruNama}
                              onChange={(e) =>
                                setDraft((prev) => ({ ...prev, guruNama: e.target.value }))
                              }
                              placeholder="Nama lengkap + gelar guru"
                              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={draft.guruNip}
                                onChange={(e) =>
                                  setDraft((prev) => ({ ...prev, guruNip: e.target.value }))
                                }
                                placeholder="NIP (opsional)"
                                className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomGuruMode(false);
                                  if (!teacherOptions.some((t) => t.key === normalizeTeacherName(draft.guruNama))) {
                                    setDraft((prev) => ({
                                      ...prev,
                                      guruNama: defaultGuruNama,
                                      guruNip: defaultGuruNip,
                                    }));
                                  }
                                }}
                                className="px-2.5 py-2 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap"
                              >
                                Daftar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-slate-600">
                          Penyusun terpilih:{' '}
                          <strong className="text-slate-900">
                            {draft.guruNama || currentUser.nama || activeSubject?.guruPengampu || '-'}
                          </strong>
                          {(draft.guruNama ? draft.guruNip : currentUser.nip || activeSubject?.nipGuru) &&
                            ` (${formatNipLabel(draft.guruNama ? draft.guruNip : currentUser.nip || activeSubject?.nipGuru)})`}
                        </p>
                        <button
                          type="button"
                          onClick={handleGenerateAi}
                          disabled={generatingAi || !activeSubject}
                      className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-55 rounded-xl shadow-xs transition-all whitespace-nowrap"
                    >
                      {generatingAi ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>
                        {generatingAi
                          ? 'Menyusun Modul Ajar Fase D...'
                          : 'Buat Modul Ajar Lengkap (Gemini AI)'}
                      </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Pembelajaran Mendalam (Deep Learning) Panel */}
                  <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={deepLearningEnabled}
                          onChange={(e) => setDeepLearningEnabled(e.target.checked)}
                          className="w-4 h-4 rounded border-indigo-400 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="text-xs sm:text-sm font-semibold text-indigo-950">
                          Akomodasi Pembelajaran Mendalam (Deep Learning)
                        </span>
                      </label>
                      {deepLearningEnabled && (
                        <button
                          type="button"
                          onClick={() => setShowDeepFramework((v) => !v)}
                          className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 underline underline-offset-2 self-start sm:self-auto"
                        >
                          {showDeepFramework
                            ? 'Sembunyikan Detail Kerangka'
                            : 'Atur Kemitraan, Lingkungan & Digital'}
                        </button>
                      )}
                    </div>

                    {deepLearningEnabled && (
                      <div className="space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-700 mr-1">
                            Prinsip:
                          </span>
                          {PRINSIP_PEMBELAJARAN_MENDALAM.map((prinsip) => {
                            const active = selectedPrinsip.includes(prinsip);
                            return (
                              <button
                                key={prinsip}
                                type="button"
                                onClick={() => {
                                  setSelectedPrinsip((prev) =>
                                    active
                                      ? prev.length > 1
                                        ? prev.filter((p) => p !== prinsip)
                                        : prev
                                      : [...prev, prinsip],
                                  );
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                                  active
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                {prinsip}
                              </button>
                            );
                          })}
                          <span className="text-[11px] text-indigo-800 ml-1">
                            · Pengalaman Belajar: <strong>Memahami → Mengaplikasi → Merefleksi</strong>
                          </span>
                        </div>

                        <div>
                          <span className="block font-semibold text-slate-700 mb-1.5">
                            8 Dimensi Profil Lulusan (klik untuk sinkronkan ke Modul):
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {DIMENSI_PROFIL_LULUSAN.map((dim) => {
                              const active = selectedDimensi.includes(dim);
                              return (
                                <button
                                  key={dim}
                                  type="button"
                                  onClick={() => {
                                    const next = active
                                      ? selectedDimensi.filter((d) => d !== dim)
                                      : [...selectedDimensi, dim].slice(0, 8);
                                    setSelectedDimensi(next);
                                    if (next.length > 0) {
                                      setDraft((prev) => ({
                                        ...prev,
                                        profilText: next.join('\n'),
                                      }));
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                                    active
                                      ? 'bg-violet-600 text-white border-violet-600'
                                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                  }`}
                                >
                                  {dim}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {showDeepFramework && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                Kemitraan Pembelajaran (opsional)
                              </label>
                              <input
                                type="text"
                                value={kemitraanHint}
                                onChange={(e) => setKemitraanHint(e.target.value)}
                                placeholder="Misal: Kolaborasi teman sebaya & orang tua"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                Lingkungan Pembelajaran (opsional)
                              </label>
                              <input
                                type="text"
                                value={lingkunganHint}
                                onChange={(e) => setLingkunganHint(e.target.value)}
                                placeholder="Misal: Kelas kolaboratif aman & terbuka"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                Pemanfaatan Digital (opsional)
                              </label>
                              <input
                                type="text"
                                value={digitalHint}
                                onChange={(e) => setDigitalHint(e.target.value)}
                                placeholder="Misal: PhET / Quizizz / Canva / Video"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {aiError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{aiError}</span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Editable Sections A - E */}
            <div className="grid grid-cols-1 gap-5">
              {/* A. Informasi Umum */}
              <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 sm:px-6 py-3.5 bg-sky-50/80 border-b border-sky-100 flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-sky-700 shrink-0" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    A. Informasi Umum
                  </h3>
                </div>
                <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Kompetensi Awal
                    </label>
                    <textarea
                      rows={3}
                      value={draft.kompetensiAwal}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, kompetensiAwal: e.target.value }))
                      }
                      placeholder="Pengetahuan/keterampilan prasyarat sebelum mempelajari materi ini..."
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Dimensi Profil Lulusan / Profil Pelajar Pancasila (1 per baris)
                    </label>
                    <textarea
                      rows={3}
                      value={draft.profilText}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, profilText: e.target.value }))
                      }
                      placeholder="Penalaran Kritis&#10;Kreativitas&#10;Kolaborasi"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Sarana, Lingkungan Belajar &amp; Pemanfaatan Digital
                    </label>
                    <textarea
                      rows={3}
                      value={draft.saranaPrasarana}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, saranaPrasarana: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Target Siswa, Diferensiasi &amp; Kemitraan Pembelajaran
                    </label>
                    <textarea
                      rows={3}
                      value={draft.targetPesertaDidik}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          targetPesertaDidik: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>
              </section>

              {/* B. Komponen Inti */}
              <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 sm:px-6 py-3.5 bg-teal-50/80 border-b border-teal-100 flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    B. Komponen Inti
                  </h3>
                </div>
                <div className="p-4 sm:p-6 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tujuan Pembelajaran (Fase D) <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      rows={3}
                      value={draft.tujuanPembelajaran}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          tujuanPembelajaran: e.target.value,
                        }))
                      }
                      placeholder="Contoh: Peserta didik mampu menganalisis dan menyelesaikan masalah kontekstual..."
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pemahaman Bermakna &amp; Prinsip Mendalam (Berkesadaran · Bermakna · Menggembirakan)
                      </label>
                      <textarea
                        rows={4}
                        value={draft.pemahamanBermakna}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pemahamanBermakna: e.target.value,
                          }))
                        }
                        placeholder="Manfaat kontekstual dalam kehidupan nyata serta penekanan belajar berkesadaran, bermakna, dan menggembirakan..."
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pertanyaan Pemantik HOTS (1 pertanyaan per baris)
                      </label>
                      <textarea
                        rows={4}
                        value={draft.pemantikText}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, pemantikText: e.target.value }))
                        }
                        placeholder="Pertanyaan pemantik rasa ingin tahu siswa..."
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* C. Kegiatan Pembelajaran */}
              <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 sm:px-6 py-3.5 bg-cyan-50/80 border-b border-cyan-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <ClipboardList className="w-4 h-4 text-cyan-700 shrink-0" />
                    <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                      C. Kegiatan Pembelajaran Mendalam ({draft.modelPembelajaran})
                    </h3>
                  </div>
                  <span className="hidden sm:inline text-[11px] font-medium text-cyan-900">
                    Memahami · Mengaplikasi · Merefleksi
                  </span>
                </div>
                <div className="p-4 sm:p-6 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      1. Pendahuluan (Berkesadaran · Bermakna · Menggembirakan){' '}
                      <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      rows={4}
                      value={draft.kegiatanPendahuluan}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          kegiatanPendahuluan: e.target.value,
                        }))
                      }
                      placeholder="Salam, doa, kesiapan belajar berkesadaran (mindful), apersepsi bermakna, suasana menggembirakan, dan tujuan pembelajaran..."
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      2. Kegiatan Inti (Sintaks {draft.modelPembelajaran} · Memahami → Mengaplikasi → Merefleksi){' '}
                      <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      rows={8}
                      value={draft.kegiatanInti}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, kegiatanInti: e.target.value }))
                      }
                      placeholder="Tahap Memahami, Tahap Mengaplikasi, dan Tahap Merefleksi sesuai sintaks model pembelajaran..."
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      3. Penutup (Refleksi Mendalam &amp; Tindak Lanjut){' '}
                      <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      rows={3}
                      value={draft.kegiatanPenutup}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          kegiatanPenutup: e.target.value,
                        }))
                      }
                      placeholder="Kesimpulan bermakna bersama murid, refleksi diri/kelompok berkesadaran, penguatan, rencana tindak lanjut, dan salam..."
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    />
                  </div>
                </div>
              </section>

              {/* D. Asesmen, Rubrik & KKTP */}
              <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 sm:px-6 py-3.5 bg-amber-50/80 border-b border-amber-100 flex items-center gap-2.5">
                  <FileText className="w-4 h-4 text-amber-700 shrink-0" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    D. Asesmen, Rubrik Penilaian &amp; KKTP
                  </h3>
                </div>
                <div className="p-4 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Asesmen Diagnostik
                      </label>
                      <textarea
                        rows={4}
                        value={draft.asesmenDiagnostik}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            asesmenDiagnostik: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Asesmen Formatif
                      </label>
                      <textarea
                        rows={4}
                        value={draft.asesmenFormatif}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            asesmenFormatif: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Asesmen Sumatif
                      </label>
                      <textarea
                        rows={4}
                        value={draft.asesmenSumatif}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            asesmenSumatif: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Rubrik Penilaian
                      </label>
                      <textarea
                        rows={5}
                        value={draft.rubrikPenilaian}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            rubrikPenilaian: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Kriteria Ketercapaian Tujuan Pembelajaran (KKTP) &amp; Remedial/Pengayaan
                      </label>
                      <textarea
                        rows={5}
                        value={draft.kktpDeskripsi}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            kktpDeskripsi: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* E. LKPD Siap Pakai */}
              <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 sm:px-6 py-3.5 bg-emerald-50/80 border-b border-emerald-100 flex items-center gap-2.5">
                  <BookMarked className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    E. Lembar Kerja Peserta Didik (LKPD) Siap Pakai
                  </h3>
                </div>
                <div className="p-4 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Judul LKPD
                      </label>
                      <input
                        type="text"
                        value={draft.lkpdJudul}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, lkpdJudul: e.target.value }))
                        }
                        placeholder="Judul LKPD..."
                        className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Petunjuk Pengerjaan LKPD
                      </label>
                      <input
                        type="text"
                        value={draft.lkpdPetunjuk}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, lkpdPetunjuk: e.target.value }))
                        }
                        placeholder="Petunjuk ringkas bagi siswa/kelompok..."
                        className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Aktivitas, Soal &amp; Tugas LKPD
                    </label>
                    <textarea
                      rows={6}
                      value={draft.lkpdTugas}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, lkpdTugas: e.target.value }))
                      }
                      placeholder="Instruksi diskusi, soal kontekstual, dan langkah kerja LKPD siap cetak..."
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Action Toolbar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Menyimpan Modul Ajar otomatis menyinkronkan TP, Materi, dan Kegiatan ke{' '}
                <strong className="text-slate-800">Bank TP Fase D</strong> pada menu Jurnal Harian.
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const snap = validateForExport();
                    if (snap) setPrintPreviewModule(snap);
                  }}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>Pratinjau Cetak</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const snap = validateForExport();
                    if (snap) exportModulAjarPDF(snap, db.config);
                  }}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors whitespace-nowrap"
                >
                  <FileDown className="w-4 h-4" />
                  <span>Unduh PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const snap = validateForExport();
                    if (snap) exportModulAjarWord(snap, db.config);
                  }}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-xl transition-colors whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  <span>Unduh Word (.doc)</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveToArchive}
                  disabled={saving}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-55 rounded-xl shadow-xs transition-colors whitespace-nowrap"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{saving ? 'Menyimpan...' : 'Simpan ke Arsip'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : subTab === 'cp_tp' ? (
          <CpTpManagerPanel
            db={db}
            currentUser={currentUser}
            selectedSubjectId={draft.subjectId || defaultSubjectId}
            onChangeSubject={(sid) => {
              onChangeSubject(sid);
              setDraft((prev) => ({ ...prev, subjectId: sid }));
            }}
            onSaveSubjectCurriculum={onSaveSubjectCurriculum}
            onNotify={onNotify}
            allowBatchAllSubjects={currentUser.role === 'kurikulum'}
            onUseTpInModule={(entry, sid) => {
              setDraft((prev) => ({
                ...prev,
                tingkat: entry.tingkat,
                subjectId: sid,
                topikMateri: entry.materi,
                tujuanPembelajaran: entry.tp,
              }));
              onChangeSubject(sid);
              setSubTab('editor');
              onNotify(
                'info',
                `TP "${entry.kodeTp}" dimuat ke form Modul Ajar.`,
              );
            }}
          />
        ) : (
          /* Archive & Bank TP Tab */
          <div className="space-y-6">
            {/* Filter bar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Filter Kelas Fase D
                </label>
                <select
                  value={archiveFilterTingkat}
                  onChange={(e) =>
                    setArchiveFilterTingkat(e.target.value as 'ALL' | '7' | '8' | '9')
                  }
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">Semua Tingkat (VII–IX)</option>
                  <option value="7">Kelas VII</option>
                  <option value="8">Kelas VIII</option>
                  <option value="9">Kelas IX</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Filter Mata Pelajaran
                </label>
                <select
                  value={archiveFilterSubject}
                  onChange={(e) => setArchiveFilterSubject(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">Semua Mapel ({allowedSubjects.length})</option>
                  {allowedSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Cari Topik / Model / Penyusun
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={archiveSearch}
                    onChange={(e) => setArchiveSearch(e.target.value)}
                    placeholder="Ketik kata kunci..."
                    className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Saved Modules List */}
            {modulesList.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
                <BookMarked className="w-8 h-8 text-indigo-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800">
                  Belum ada Modul Ajar tersimpan pada arsip ini.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Buat Modul Ajar baru melalui tab &ldquo;Susun Modul&rdquo; lalu simpan ke arsip.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {modulesList.map((mod) => (
                  <article
                    key={mod.id}
                    className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs flex flex-col"
                  >
                    <div
                      aria-hidden="true"
                      className="h-1 w-full bg-gradient-to-r from-indigo-500 via-violet-500 to-purple-500"
                    />
                    <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 text-xs font-semibold rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">
                            Kelas {mod.tingkat} (Fase D)
                          </span>
                          <span className="px-2 py-0.5 text-xs font-semibold rounded-md bg-violet-50 text-violet-800 border border-violet-200">
                            {mod.subjectNama}
                          </span>
                          <span className="px-2 py-0.5 text-xs font-medium rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            {mod.alokasiJp}
                          </span>
                        </div>
                      </div>

                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {mod.topikMateri}
                        </h3>
                        <p className="text-xs text-indigo-700 font-medium mt-0.5">
                          Model: {mod.modelPembelajaran}
                        </p>
                      </div>

                      <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed bg-slate-50 border border-slate-200/70 rounded-xl p-2.5">
                        <strong className="text-slate-800">TP:</strong> {mod.tujuanPembelajaran}
                      </p>

                      <p className="text-[11px] text-slate-500">
                        Disusun oleh <strong className="text-slate-700">{mod.guruNama}</strong>
                        {mod.guruNip ? ` · ${formatNipLabel(mod.guruNip)}` : ''}
                      </p>

                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 mt-auto">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadArchivedModule(mod)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Buka &amp; Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintPreviewModule(mod)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak</span>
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

            {/* Bank TP Fase D Manager */}
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-4 sm:px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    Bank TP &amp; Materi Fase D ({allBankTpOptions.length} entri)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Gabungan TP hasil generator AI Jurnal Harian dan Arsip Modul Ajar yang siap dipakai ulang pada kedua menu.
                  </p>
                </div>
              </div>

              {allBankTpOptions.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Belum ada data di Bank TP Fase D. Muat daftar TP dari menu Jurnal Mengajar atau simpan Modul Ajar di atas.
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
                          <span className="font-semibold text-indigo-700">
                            Kls {item.tingkat} · {item.subjectNama}
                          </span>
                          {item.kodeTp && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px]">
                              {item.kodeTp}
                            </span>
                          )}
                          <span className="text-slate-400">·</span>
                          <span className="font-medium text-slate-700">
                            {item.source === 'modul_ajar'
                              ? 'Dari Modul Ajar'
                              : item.id.startsWith('cloud-')
                                ? 'Database Cloud'
                                : 'Dari AI Jurnal'}
                          </span>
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
                            setDraft((prev) => ({
                              ...prev,
                              tingkat: item.tingkat,
                              subjectId: item.subjectId,
                              topikMateri: item.materi,
                              tujuanPembelajaran: item.tp,
                            }));
                            onChangeSubject(item.subjectId);
                            setSubTab('editor');
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Pakai di Modul
                        </button>
                        {item.source !== 'modul_ajar' && !item.id.startsWith('cloud-') && (
                          <button
                            type="button"
                            onClick={() => handleDeleteBankItem(item)}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Hapus dari Bank TP lokal"
                          >
                            <Trash2 className="w-4 h-4" />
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

      {/* Print Preview Modal + Printable Portrait Document */}
      <PrintPreviewModal
        open={Boolean(printPreviewModule)}
        onClose={() => setPrintPreviewModule(null)}
        title="Pratinjau Cetak Modul Ajar Kurikulum Merdeka"
        subtitle={
          printPreviewModule
            ? `Kelas ${printPreviewModule.tingkat} · ${printPreviewModule.subjectNama} · ${printPreviewModule.topikMateri}`
            : ''
        }
        paperOrientation="portrait"
        onPrintNow={() => window.print()}
        onDownloadPdf={() => {
          if (printPreviewModule) {
            exportModulAjarPDF(printPreviewModule, db.config);
          }
        }}
      >
        {printPreviewModule && (
          <div className="text-black text-xs leading-relaxed space-y-4">
            <div className="text-center border-b-2 border-black pb-3">
              <h1 className="text-sm font-bold uppercase tracking-wide">
                MODUL AJAR KURIKULUM MERDEKA ({printPreviewModule.fase.toUpperCase()})
              </h1>
              <h2 className="text-sm font-bold uppercase mt-0.5">
                {db.config.namaSekolah}
              </h2>
              <p className="text-[11px] mt-1">
                {db.config.npsn ? `NPSN ${db.config.npsn} · ` : ''}Kelas{' '}
                {printPreviewModule.tingkat} · Semester {printPreviewModule.semester} · Tahun
                Ajaran {printPreviewModule.tahunAjaran}
              </p>
            </div>

            <div>
              <h3 className="font-bold bg-slate-100 border border-black px-2 py-1">
                A. INFORMASI UMUM
              </h3>
              <table className="w-full border-collapse text-[11px]">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold w-44">
                      Penyusun / Guru Mapel
                    </td>
                    <td className="border border-black px-2 py-1">
                      {printPreviewModule.guruNama}
                      {printPreviewModule.guruNip
                        ? ` (${formatNipLabel(printPreviewModule.guruNip)})`
                        : ''}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold">
                      Mata Pelajaran / Kelas
                    </td>
                    <td className="border border-black px-2 py-1">
                      {printPreviewModule.subjectNama} · Kelas {printPreviewModule.tingkat} (
                      {printPreviewModule.fase})
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold">
                      Alokasi &amp; Model
                    </td>
                    <td className="border border-black px-2 py-1">
                      {printPreviewModule.alokasiJp} · {printPreviewModule.modelPembelajaran}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold">
                      Kompetensi Awal
                    </td>
                    <td className="border border-black px-2 py-1 whitespace-pre-line">
                      {printPreviewModule.kompetensiAwal || '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold">
                      Dimensi Profil Lulusan
                    </td>
                    <td className="border border-black px-2 py-1">
                      {printPreviewModule.profilPelajarPancasila.join(', ') || '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold">
                      Sarana, Lingkungan &amp; Kemitraan
                    </td>
                    <td className="border border-black px-2 py-1 whitespace-pre-line">
                      {printPreviewModule.saranaPrasarana || '-'}
                      {'\n'}
                      {printPreviewModule.targetPesertaDidik || '-'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="font-bold bg-slate-100 border border-black px-2 py-1">
                B. KOMPONEN INTI
              </h3>
              <table className="w-full border-collapse text-[11px]">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold w-44">
                      Topik / Materi
                    </td>
                    <td className="border border-black px-2 py-1 font-semibold">
                      {printPreviewModule.topikMateri}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold">
                      Tujuan Pembelajaran
                    </td>
                    <td className="border border-black px-2 py-1 whitespace-pre-line">
                      {printPreviewModule.tujuanPembelajaran}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold">
                      Pemahaman Bermakna &amp; Prinsip Mendalam
                    </td>
                    <td className="border border-black px-2 py-1 whitespace-pre-line">
                      {printPreviewModule.pemahamanBermakna || '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1 font-semibold">
                      Pertanyaan Pemantik
                    </td>
                    <td className="border border-black px-2 py-1">
                      {printPreviewModule.pertanyaanPemantik.map((q, idx) => (
                        <div key={idx}>
                          {idx + 1}. {q}
                        </div>
                      ))}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="font-bold bg-slate-100 border border-black px-2 py-1">
                C. KEGIATAN PEMBELAJARAN MENDALAM ({printPreviewModule.modelPembelajaran})
              </h3>
              <div className="border border-t-0 border-black p-2.5 space-y-2 text-[11px]">
                <div>
                  <p className="font-bold">1. Pendahuluan (Berkesadaran · Bermakna · Menggembirakan)</p>
                  <p className="whitespace-pre-line">{printPreviewModule.kegiatanPendahuluan}</p>
                </div>
                <div>
                  <p className="font-bold">2. Kegiatan Inti (Memahami · Mengaplikasi · Merefleksi)</p>
                  <p className="whitespace-pre-line">{printPreviewModule.kegiatanInti}</p>
                </div>
                <div>
                  <p className="font-bold">3. Penutup (Refleksi Mendalam &amp; Tindak Lanjut)</p>
                  <p className="whitespace-pre-line">{printPreviewModule.kegiatanPenutup}</p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="font-bold bg-slate-100 border border-black px-2 py-1">
                D. ASESMEN, RUBRIK &amp; KKTP
              </h3>
              <div className="border border-t-0 border-black p-2.5 space-y-1.5 text-[11px]">
                <p className="whitespace-pre-line">
                  <strong>Diagnostik:</strong> {printPreviewModule.asesmenDiagnostik || '-'}
                </p>
                <p className="whitespace-pre-line">
                  <strong>Formatif:</strong> {printPreviewModule.asesmenFormatif || '-'}
                </p>
                <p className="whitespace-pre-line">
                  <strong>Sumatif:</strong> {printPreviewModule.asesmenSumatif || '-'}
                </p>
                <p className="whitespace-pre-line">
                  <strong>Rubrik Penilaian:</strong> {printPreviewModule.rubrikPenilaian || '-'}
                </p>
                <p className="whitespace-pre-line">
                  <strong>KKTP:</strong> {printPreviewModule.kktpDeskripsi || '-'}
                </p>
              </div>
            </div>

            <div>
              <h3 className="font-bold bg-slate-100 border border-black px-2 py-1">
                E. LKPD: {printPreviewModule.lkpdJudul || printPreviewModule.topikMateri}
              </h3>
              <div className="border border-t-0 border-black p-2.5 space-y-1.5 text-[11px]">
                <p>
                  <strong>Nama Siswa / Kelompok:</strong>{' '}
                  ................................................................. Kelas: ...........
                </p>
                <p className="whitespace-pre-line">
                  <strong>Petunjuk:</strong> {printPreviewModule.lkpdPetunjuk || '-'}
                </p>
                <p className="whitespace-pre-line">{printPreviewModule.lkpdTugas || '-'}</p>
              </div>
            </div>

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

      {/* Print-only view when window.print() is triggered */}
      {printPreviewModule && (
        <div className="hidden print:block text-black text-xs leading-relaxed space-y-3">
          <div className="text-center border-b-2 border-black pb-2">
            <h1 className="text-sm font-bold uppercase">
              MODUL AJAR KURIKULUM MERDEKA ({printPreviewModule.fase.toUpperCase()})
            </h1>
            <h2 className="text-sm font-bold uppercase">{db.config.namaSekolah}</h2>
            <p className="text-[11px]">
              {db.config.npsn ? `NPSN ${db.config.npsn} · ` : ''}Kelas{' '}
              {printPreviewModule.tingkat} · Semester {printPreviewModule.semester} · TA{' '}
              {printPreviewModule.tahunAjaran}
            </p>
          </div>

          <h3 className="font-bold">A. INFORMASI UMUM</h3>
          <table className="w-full border-collapse text-[11px]">
            <tbody>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold w-44">Penyusun</td>
                <td className="border border-black px-2 py-1">
                  {printPreviewModule.guruNama}
                  {printPreviewModule.guruNip ? ` (${formatNipLabel(printPreviewModule.guruNip)})` : ''}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Mapel / Kelas</td>
                <td className="border border-black px-2 py-1">
                  {printPreviewModule.subjectNama} · Kelas {printPreviewModule.tingkat} ({printPreviewModule.alokasiJp})
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Model &amp; Pendekatan</td>
                <td className="border border-black px-2 py-1">
                  {printPreviewModule.modelPembelajaran} (Pembelajaran Mendalam)
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Kompetensi Awal</td>
                <td className="border border-black px-2 py-1 whitespace-pre-line">{printPreviewModule.kompetensiAwal || '-'}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Dimensi Profil Lulusan</td>
                <td className="border border-black px-2 py-1">{printPreviewModule.profilPelajarPancasila.join(', ') || '-'}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Sarana, Lingkungan &amp; Kemitraan</td>
                <td className="border border-black px-2 py-1 whitespace-pre-line">
                  {printPreviewModule.saranaPrasarana || '-'}{'\n'}{printPreviewModule.targetPesertaDidik || '-'}
                </td>
              </tr>
            </tbody>
          </table>

          <h3 className="font-bold">B. KOMPONEN INTI</h3>
          <table className="w-full border-collapse text-[11px]">
            <tbody>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold w-44">Topik / Materi</td>
                <td className="border border-black px-2 py-1 font-semibold">{printPreviewModule.topikMateri}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Tujuan Pembelajaran</td>
                <td className="border border-black px-2 py-1 whitespace-pre-line">{printPreviewModule.tujuanPembelajaran}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Pemahaman Bermakna &amp; Prinsip Mendalam</td>
                <td className="border border-black px-2 py-1 whitespace-pre-line">{printPreviewModule.pemahamanBermakna || '-'}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-semibold">Pertanyaan Pemantik</td>
                <td className="border border-black px-2 py-1">
                  {printPreviewModule.pertanyaanPemantik.map((q, i) => `${i + 1}. ${q}`).join('\n')}
                </td>
              </tr>
            </tbody>
          </table>

          <h3 className="font-bold">C. KEGIATAN PEMBELAJARAN MENDALAM ({printPreviewModule.modelPembelajaran})</h3>
          <div className="border border-black p-2 text-[11px] space-y-1.5">
            <p className="whitespace-pre-line"><strong>1. Pendahuluan (Berkesadaran · Bermakna · Menggembirakan):</strong>{'\n'}{printPreviewModule.kegiatanPendahuluan}</p>
            <p className="whitespace-pre-line"><strong>2. Kegiatan Inti (Memahami · Mengaplikasi · Merefleksi):</strong>{'\n'}{printPreviewModule.kegiatanInti}</p>
            <p className="whitespace-pre-line"><strong>3. Penutup (Refleksi Mendalam &amp; Tindak Lanjut):</strong>{'\n'}{printPreviewModule.kegiatanPenutup}</p>
          </div>

          <h3 className="font-bold">D. ASESMEN, RUBRIK &amp; KKTP</h3>
          <div className="border border-black p-2 text-[11px] space-y-1">
            <p className="whitespace-pre-line"><strong>Diagnostik:</strong> {printPreviewModule.asesmenDiagnostik || '-'}</p>
            <p className="whitespace-pre-line"><strong>Formatif:</strong> {printPreviewModule.asesmenFormatif || '-'}</p>
            <p className="whitespace-pre-line"><strong>Sumatif:</strong> {printPreviewModule.asesmenSumatif || '-'}</p>
            <p className="whitespace-pre-line"><strong>Rubrik:</strong> {printPreviewModule.rubrikPenilaian || '-'}</p>
            <p className="whitespace-pre-line"><strong>KKTP:</strong> {printPreviewModule.kktpDeskripsi || '-'}</p>
          </div>

          <h3 className="font-bold">E. LKPD: {printPreviewModule.lkpdJudul || printPreviewModule.topikMateri}</h3>
          <div className="border border-black p-2 text-[11px] space-y-1">
            <p><strong>Nama / Kelompok:</strong> ..................................................... Kelas: ...........</p>
            <p className="whitespace-pre-line"><strong>Petunjuk:</strong> {printPreviewModule.lkpdPetunjuk || '-'}</p>
            <p className="whitespace-pre-line">{printPreviewModule.lkpdTugas || '-'}</p>
          </div>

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
          if (draft.id === targetId) {
            setDraft((prev) => ({ ...prev, id: undefined }));
          }
        }}
      />
    </>
  );
}
