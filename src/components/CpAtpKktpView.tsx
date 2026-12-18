import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BookOpen,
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
  AtpDistribusiItem,
  CoverAccentColor,
  CoverLayoutTheme,
  CpAtpKktpPlan,
  CpElemenItem,
  DatabaseState,
  KktpMethodType,
  RoleMode,
  Subject,
  TeacherCoverConfig,
  UserAccount,
} from '../types/curriculum.ts';
import { formatNipLabel, formatPrintDateDMY } from '../utils/calculations.ts';
import {
  COVER_ACCENT_PALETTES,
  COVER_IMAGE_PRESETS,
  COVER_THEME_OPTIONS,
  buildDefaultAtpDistribusi,
  buildDefaultCpElemen,
  buildDefaultKktpIntervals,
  compressCoverImageFile,
  createNewCpAtpKktpDraft,
  resolveCoverImageSrc,
} from '../utils/cpAtpKktpData.ts';
import {
  exportCpAtpKktpDocx,
  exportCpAtpKktpExcel,
  exportCpAtpKktpPdf,
  type CpAtpKktpExportMode,
} from '../utils/cpAtpKktpExport.ts';
import { isValidLogoDataUrl } from '../utils/kopSuratHelper.ts';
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

interface CpAtpKktpViewProps {
  db: DatabaseState;
  roleMode: RoleMode;
  currentUser: UserAccount;
  selectedSubjectId: string;
  onChangeSubject: (subjectId: string) => void;
  onSavePlan: (
    payload: Omit<CpAtpKktpPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<string>;
  onDeletePlan: (planId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type SubTab = 'cp_atp' | 'kktp' | 'cover' | 'arsip';

function TeacherCoverSheet({
  cover,
  subjectNama,
  tingkat,
  guruNama,
  guruNip,
  config,
  compact = false,
}: {
  cover: TeacherCoverConfig;
  subjectNama: string;
  tingkat: string;
  guruNama: string;
  guruNip: string;
  config: DatabaseState['config'];
  compact?: boolean;
}) {
  const palette = COVER_ACCENT_PALETTES[cover.accentColor] ?? COVER_ACCENT_PALETTES.teal;
  const imgSrc = resolveCoverImageSrc(cover);
  const leftLogo =
    cover.showKopLogos && isValidLogoDataUrl(config.logoDinasDataUrl)
      ? config.logoDinasDataUrl
      : '';
  const rightLogo =
    cover.showKopLogos && isValidLogoDataUrl(config.logoSekolahDataUrl)
      ? config.logoSekolahDataUrl
      : '';

  const isEditorial = cover.theme === 'editorial_kanvas';
  const isModernSplit = cover.theme === 'modern_split';
  const isNusantara = cover.theme === 'nusantara_formal';

  return (
    <div
      className={`relative bg-white text-slate-900 overflow-hidden flex flex-col justify-between ${
        compact ? 'p-5 min-h-[680px]' : 'p-8 sm:p-10 min-h-[960px]'
      }`}
      style={{
        border: isModernSplit
          ? `1px solid ${palette.borderHex}`
          : `2px solid ${palette.primaryHex}`,
      }}
    >
      {/* Decorative Side Ribbon for Modern Split */}
      {isModernSplit && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-4"
          style={{ backgroundColor: palette.primaryHex }}
        />
      )}

      {/* Inner Hairline Frame for Klasik / Nusantara */}
      {(cover.theme === 'klasik_bingkai' || isNusantara) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2.5"
          style={{
            border: isNusantara
              ? `1px dashed ${palette.primaryHex}`
              : `1px solid ${palette.borderHex}`,
          }}
        />
      )}

      {/* Top Institution Block */}
      <div
        className={`relative z-10 ${isModernSplit ? 'pl-4' : ''} ${
          isEditorial ? '-mx-8 -mt-8 sm:-mx-10 sm:-mt-10 px-8 py-6 text-white mb-6' : 'mb-5'
        }`}
        style={isEditorial ? { backgroundColor: palette.primaryHex } : undefined}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="w-14 h-14 flex items-center justify-center shrink-0">
            {leftLogo && (
              <img
                src={leftLogo}
                alt="Logo Dinas"
                className="max-h-14 max-w-14 object-contain"
              />
            )}
          </div>

          <div className="flex-1 text-center min-w-0">
            {cover.namaInstansi && (
              <p
                className={`text-[11px] font-bold tracking-wider uppercase leading-snug ${
                  isEditorial ? 'text-white/90' : 'text-slate-600'
                }`}
              >
                {cover.namaInstansi}
              </p>
            )}
            <h2
              className={`font-display text-sm sm:text-base font-extrabold tracking-tight uppercase mt-0.5 ${
                isEditorial ? 'text-white' : 'text-slate-900'
              }`}
            >
              {cover.namaSekolah || config.namaSekolah}
            </h2>
          </div>

          <div className="w-14 h-14 flex items-center justify-center shrink-0">
            {rightLogo && (
              <img
                src={rightLogo}
                alt="Logo Sekolah"
                className="max-h-14 max-w-14 object-contain"
              />
            )}
          </div>
        </div>
      </div>

      {/* Main Title + Supporting Artwork */}
      <div
        className={`relative z-10 flex-1 flex flex-col items-center justify-center text-center ${
          isModernSplit ? 'pl-4' : ''
        }`}
      >
        <div
          className="w-full max-w-[92%] rounded-xl px-5 py-4 mb-6"
          style={{
            backgroundColor: palette.softHex,
            border: `1.5px solid ${palette.borderHex}`,
          }}
        >
          <h1
            className="font-display text-lg sm:text-xl font-extrabold tracking-tight uppercase leading-snug"
            style={{ color: palette.primaryHex }}
          >
            {cover.judulUtama || 'PERANGKAT PEMBELAJARAN KURIKULUM MERDEKA'}
          </h1>
          {cover.subJudul && (
            <p className="text-xs sm:text-sm text-slate-700 mt-1.5 leading-relaxed">
              {cover.subJudul}
            </p>
          )}
        </div>

        {imgSrc && (
          <div
            className="w-full max-w-[340px] aspect-[4/3] rounded-xl overflow-hidden border bg-white mb-6 shadow-xs flex items-center justify-center"
            style={{ borderColor: palette.borderHex }}
          >
            <img
              src={imgSrc}
              alt="Ilustrasi Perangkat Guru"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="mb-5">
          <p className="text-[11px] font-semibold tracking-widest uppercase text-slate-500">
            Mata Pelajaran
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 mt-0.5 uppercase">
            {subjectNama}
          </h3>
          <p
            className="text-xs sm:text-sm font-semibold mt-1"
            style={{ color: palette.primaryHex }}
          >
            Kelas {tingkat} · {cover.fase} · {cover.semesterLabel}
          </p>
        </div>

        {/* Identity Table */}
        <div className="w-full max-w-[86%] border border-slate-300 rounded-lg overflow-hidden text-left text-xs">
          <table className="w-full border-collapse">
            <tbody>
              <tr className="border-b border-slate-200">
                <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 w-[38%]">
                  Disusun Oleh (Guru Mapel)
                </td>
                <td className="px-3 py-2 font-bold text-slate-900">
                  {guruNama || '-'}
                </td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                  NIP / NUPTK
                </td>
                <td className="px-3 py-2 font-mono text-slate-800">
                  {guruNip || '-'}
                </td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                  Mengetahui Kepala Sekolah
                </td>
                <td className="px-3 py-2 text-slate-900">
                  <span className="font-semibold">{cover.kepalaSekolah || '-'}</span>
                  {cover.nipKepalaSekolah && (
                    <span className="block text-[11px] font-mono text-slate-500">
                      NIP. {cover.nipKepalaSekolah}
                    </span>
                  )}
                </td>
              </tr>
              <tr>
                <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                  Tahun Ajaran
                </td>
                <td className="px-3 py-2 font-semibold text-slate-900 tabular-nums">
                  {cover.tahunAjaran}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer */}
      <div
        className={`relative z-10 text-center mt-6 pt-3 border-t border-slate-200 ${
          isModernSplit ? 'pl-4' : ''
        }`}
      >
        {cover.catatanCover && (
          <p className="text-[11px] text-slate-500 mb-1">{cover.catatanCover}</p>
        )}
        <p
          className="text-xs font-bold uppercase tracking-wide"
          style={{ color: palette.primaryHex }}
        >
          {cover.namaSekolah || config.namaSekolah}
          {cover.kota ? ` · ${cover.kota}` : ''} · {cover.tahunAjaran}
        </p>
      </div>
    </div>
  );
}

export function CpAtpKktpView({
  db,
  roleMode,
  currentUser,
  selectedSubjectId,
  onChangeSubject,
  onSavePlan,
  onDeletePlan,
  onNotify,
}: CpAtpKktpViewProps) {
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
    const found = selectableSubjects.find((s) => s.id === selectedSubjectId);
    if (found) return found;
    return assignedSubjects[0] ?? selectableSubjects[0];
  }, [selectableSubjects, assignedSubjects, selectedSubjectId]);

  const [tingkat, setTingkat] = useState<'7' | '8' | '9'>('7');
  const [subTab, setSubTab] = useState<SubTab>('cp_atp');
  const [atpFilterSem, setAtpFilterSem] = useState<'ALL' | 'Ganjil' | 'Genap'>('ALL');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'docx' | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<CpAtpKktpExportMode>('all');
  const [deleteCandidate, setDeleteCandidate] = useState<CpAtpKktpPlan | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);

  const savedPlans = useMemo(() => {
    const all = db.cpAtpKktpPlans ?? [];
    if (roleMode === 'kurikulum' && currentUser.role === 'kurikulum') return all;
    const assignedIds = new Set(assignedSubjects.map((s) => s.id));
    return all.filter((p) => assignedIds.has(p.subjectId) || p.guruUid === currentUser.id);
  }, [db.cpAtpKktpPlans, roleMode, currentUser.role, currentUser.id, assignedSubjects]);

  const masterTeachers = useMemo(() => buildMasterTeacherOptions(db), [db]);

  const resolveMasterTeacherForSubject = (
    sub: Subject,
    grade: '7' | '8' | '9',
  ): { nama: string; nip: string } => {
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
        nip:
          matched?.nip ||
          normalizeNipValue(loadForGrade.teacherNip) ||
          normalizeNipValue(sub.nipGuru),
      };
    }

    if (normalizeTeacherName(sub.guruPengampu)) {
      const matched = findMasterTeacherByName(db, sub.guruPengampu);
      return {
        nama: matched?.nama ?? sub.guruPengampu.trim(),
        nip: normalizeNipValue(sub.nipGuru) || matched?.nip || '',
      };
    }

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
    const sub = selectableSubjects.find((s) => s.id === subjectId) ?? activeSubject;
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
          referensiRegulasi: existing.referensiRegulasi,
          cpElemen: existing.cpElemen,
          atpItems: existing.atpItems,
          kktpThreshold: existing.kktpThreshold,
          kktpMethod: existing.kktpMethod,
          kktpIntervals: existing.kktpIntervals,
          cover: existing.cover,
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

    const fresh = createNewCpAtpKktpDraft({
      subject: sub,
      tingkat: grade,
      config: db.config,
      guruUid: currentUser.id,
      guruNama: masterDefault.nama,
      guruNip: masterDefault.nip,
      timetableLoads: db.timetable?.loads,
    });
    const { guruUid: _omit, ...draftWithoutUid } = fresh;
    return { editingId: undefined as string | undefined, draft: draftWithoutUid };
  };

  const [editingPlanId, setEditingPlanId] = useState<string | undefined>(() => {
    if (!activeSubject) return undefined;
    return makeInitialDraft(activeSubject.id, tingkat)?.editingId;
  });

  const [draft, setDraft] = useState<
    Omit<CpAtpKktpPlan, 'id' | 'guruUid' | 'createdAt' | 'updatedAt'>
  >(() => {
    if (activeSubject) {
      const init = makeInitialDraft(activeSubject.id, tingkat);
      if (init) return init.draft;
    }
    return {
      subjectId: '',
      subjectNama: '',
      tingkat: '7',
      fase: 'Fase D',
      tahunAjaran: db.config.tahunAjaran || '2026/2027',
      referensiRegulasi: 'Capaian Pembelajaran Fase D — Kepka BSKAP No. 032/H/KR/2024',
      cpElemen: [],
      atpItems: [],
      kktpThreshold: 75,
      kktpMethod: 'interval_nilai',
      kktpIntervals: buildDefaultKktpIntervals(75),
      cover: {
        judulUtama: 'PERANGKAT PEMBELAJARAN KURIKULUM MERDEKA',
        subJudul: 'CP, Distribusi ATP & JP, serta KKTP',
        namaInstansi: db.config.kopInstansi1 || 'DINAS PENDIDIKAN',
        namaSekolah: db.config.namaSekolah || 'SMP NEGERI',
        fase: 'Fase D',
        semesterLabel: 'Semester Ganjil & Genap',
        tahunAjaran: db.config.tahunAjaran || '2026/2027',
        kota: db.config.kota || '',
        kepalaSekolah: db.config.kepalaSekolah || '-',
        nipKepalaSekolah: db.config.nipKepalaSekolah || '',
        theme: 'klasik_bingkai',
        accentColor: 'teal',
        imageKey: 'akademik_nusantara',
        customImageDataUrl: '',
        catatanCover: 'Disusun sesuai Kepka BSKAP No. 032/H/KR/2024.',
        showKopLogos: true,
      },
      guruNama: currentUser.nama || 'Guru Mapel',
      guruNip: inferUserNip(currentUser, db) || '',
    };
  });

  useEffect(() => {
    if (!activeSubject) return;
    if (draft.subjectId !== activeSubject.id || draft.tingkat !== tingkat) {
      const next = makeInitialDraft(activeSubject.id, tingkat);
      if (next) {
        setEditingPlanId(next.editingId);
        setDraft(next.draft);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubject?.id, tingkat]);

  const ganjilTotalJp = useMemo(
    () =>
      draft.atpItems
        .filter((i) => i.semester === 'Ganjil')
        .reduce((acc, i) => acc + (Number(i.alokasiJp) || 0), 0),
    [draft.atpItems],
  );

  const genapTotalJp = useMemo(
    () =>
      draft.atpItems
        .filter((i) => i.semester === 'Genap')
        .reduce((acc, i) => acc + (Number(i.alokasiJp) || 0), 0),
    [draft.atpItems],
  );

  const filteredAtpItems = useMemo(() => {
    if (atpFilterSem === 'ALL') return draft.atpItems;
    return draft.atpItems.filter((i) => i.semester === atpFilterSem);
  }, [draft.atpItems, atpFilterSem]);

  const handleResetDefault = () => {
    if (!activeSubject) return;
    const jpSpec = buildDefaultCpElemen(activeSubject.nama);
    const atpRows = buildDefaultAtpDistribusi({
      subject: activeSubject,
      tingkat,
      timetableLoads: db.timetable?.loads,
    });
    const kktpVal = Math.max(40, Math.min(95, Math.round(Number(activeSubject.kktp) || 75)));
    setDraft((prev) => ({
      ...prev,
      cpElemen: jpSpec,
      atpItems: atpRows,
      kktpThreshold: kktpVal,
      kktpIntervals: buildDefaultKktpIntervals(kktpVal),
    }));
    onNotify(
      'info',
      `CP, Distribusi ATP + JP (${atpRows.length} TP), dan KKTP standar untuk ${activeSubject.nama} Kelas ${tingkat} berhasil dimuat.`,
    );
  };

  const handleSave = async () => {
    if (!draft.subjectId) {
      onNotify('error', 'Pilih mata pelajaran terlebih dahulu.');
      return;
    }
    if (draft.cpElemen.length === 0) {
      onNotify('error', 'Tambahkan minimal 1 Elemen Capaian Pembelajaran.');
      return;
    }
    if (draft.atpItems.length === 0) {
      onNotify('error', 'Tambahkan minimal 1 butir Tujuan Pembelajaran (ATP).');
      return;
    }
    setSaving(true);
    try {
      const id = await onSavePlan({
        ...draft,
        id: editingPlanId,
      });
      setEditingPlanId(id);
    } finally {
      setSaving(false);
    }
  };

  const handleAddCpElement = () => {
    const newEl: CpElemenItem = {
      id: `cp_el_${Date.now().toString(36)}`,
      nama: `Elemen Baru ${draft.cpElemen.length + 1}`,
      deskripsi: '',
    };
    setDraft((prev) => ({ ...prev, cpElemen: [...prev.cpElemen, newEl] }));
  };

  const handleUpdateCpElement = (id: string, patch: Partial<CpElemenItem>) => {
    setDraft((prev) => ({
      ...prev,
      cpElemen: prev.cpElemen.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    }));
  };

  const handleRemoveCpElement = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      cpElemen: prev.cpElemen.filter((el) => el.id !== id),
    }));
  };

  const handleAddAtpItem = (sem: 'Ganjil' | 'Genap' = 'Ganjil') => {
    const semCode = sem === 'Ganjil' ? '1' : '2';
    const nextIdx = draft.atpItems.filter((i) => i.semester === sem).length + 1;
    const defaultEl = draft.cpElemen[0]?.nama ?? 'Pemahaman Konsep';
    const newRow: AtpDistribusiItem = {
      id: `atp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      elemenCp: defaultEl,
      semester: sem,
      kodeTp: `TP.${tingkat}.${semCode}.${nextIdx}`,
      tujuanPembelajaran: '',
      materiPokok: '',
      alokasiJp: 4,
      profilLulusan: 'Penalaran Kritis, Kolaborasi',
      kktpIndikator: 'Peserta didik mampu menguasai kompetensi inti materi ini minimal kategori Baik.',
      rubrikPerluBimbingan: 'Memerlukan bimbingan intensif untuk memahami konsep dasar.',
      rubrikCukup: 'Memahami konsep dasar namun masih keliru pada penerapannya.',
      rubrikBaik: 'Mampu memahami dan menerapkan konsep dengan tepat.',
      rubrikSangatBaik: 'Mampu menganalisis dan menerapkan konsep secara kritis dan mandiri.',
    };
    setDraft((prev) => ({ ...prev, atpItems: [...prev.atpItems, newRow] }));
  };

  const handleUpdateAtpItem = (id: string, patch: Partial<AtpDistribusiItem>) => {
    setDraft((prev) => ({
      ...prev,
      atpItems: prev.atpItems.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  const handleMoveAtpItem = (id: string, dir: -1 | 1) => {
    setDraft((prev) => {
      const idx = prev.atpItems.findIndex((i) => i.id === id);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.atpItems.length) return prev;
      const copy = [...prev.atpItems];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return { ...prev, atpItems: copy };
    });
  };

  const handleDeleteAtpItem = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      atpItems: prev.atpItems.filter((it) => it.id !== id),
    }));
  };

  const handleUpdateThreshold = (rawVal: number) => {
    const clean = Math.max(40, Math.min(95, Math.round(rawVal || 75)));
    setDraft((prev) => ({
      ...prev,
      kktpThreshold: clean,
      kktpIntervals: buildDefaultKktpIntervals(clean),
    }));
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressCoverImageFile(file);
      setDraft((prev) => ({
        ...prev,
        cover: {
          ...prev.cover,
          imageKey: 'custom',
          customImageDataUrl: compressed,
        },
      }));
      onNotify('success', 'Gambar pendukung cover berhasil diunggah.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengunggah gambar cover.');
    }
  };

  const handleLoadSavedPlan = (plan: CpAtpKktpPlan) => {
    onChangeSubject(plan.subjectId);
    setTingkat(plan.tingkat);
    const canEditPlan = currentUser.role === 'kurikulum' || plan.guruUid === currentUser.id;
    setEditingPlanId(canEditPlan ? plan.id : undefined);
    setDraft({
      subjectId: plan.subjectId,
      subjectNama: plan.subjectNama,
      tingkat: plan.tingkat,
      fase: plan.fase,
      tahunAjaran: plan.tahunAjaran,
      referensiRegulasi: plan.referensiRegulasi,
      cpElemen: plan.cpElemen,
      atpItems: plan.atpItems,
      kktpThreshold: plan.kktpThreshold,
      kktpMethod: plan.kktpMethod,
      kktpIntervals: plan.kktpIntervals,
      cover: plan.cover,
      guruNama: plan.guruNama,
      guruNip: plan.guruNip,
    });
    setSubTab('cp_atp');
    onNotify('info', `Perangkat ${plan.subjectNama} Kelas ${plan.tingkat} dimuat ke editor.`);
  };

  const openPrintPreview = (mode: CpAtpKktpExportMode) => {
    setPreviewMode(mode);
    setPreviewOpen(true);
  };

  const handleDownloadPdf = async (mode: CpAtpKktpExportMode) => {
    setExporting('pdf');
    try {
      await exportCpAtpKktpPdf(draft, db.config, mode);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengekspor PDF.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadDocx = async () => {
    setExporting('docx');
    try {
      await exportCpAtpKktpDocx(draft, db.config);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengekspor Word.');
    } finally {
      setExporting(null);
    }
  };

  const renderPrintableBody = (mode: CpAtpKktpExportMode) => (
    <div className="space-y-8 text-black">
      {(mode === 'all' || mode === 'cover') && (
        <div className="break-after-page">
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
        <div className="break-after-page space-y-4">
          <KopSuratHeader
            config={db.config}
            compact
            extraLine={`${draft.subjectNama} · Kelas ${draft.tingkat} (${draft.fase}) · Tahun Ajaran ${draft.tahunAjaran}`}
          />
          <div className="text-center">
            <h2 className="text-sm font-bold uppercase tracking-wide">
              CAPAIAN PEMBELAJARAN (CP) & DISTRIBUSI ALUR TUJUAN PEMBELAJARAN (ATP)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {draft.referensiRegulasi} · Mata Pelajaran {draft.subjectNama} · Kelas {draft.tingkat}
            </p>
          </div>

          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 px-2 py-1.5 w-8 text-center">No</th>
                <th className="border border-slate-400 px-2 py-1.5 w-44 text-left">Elemen CP</th>
                <th className="border border-slate-400 px-2 py-1.5 text-left">Deskripsi Capaian Pembelajaran Fase D</th>
              </tr>
            </thead>
            <tbody>
              {draft.cpElemen.map((el, idx) => (
                <tr key={el.id}>
                  <td className="border border-slate-400 px-2 py-1.5 text-center tabular-nums">{idx + 1}</td>
                  <td className="border border-slate-400 px-2 py-1.5 font-semibold">{el.nama}</td>
                  <td className="border border-slate-400 px-2 py-1.5 leading-relaxed">{el.deskripsi}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <table className="w-full border-collapse border border-slate-400 text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 px-1.5 py-1.5 text-center w-8">No</th>
                <th className="border border-slate-400 px-1.5 py-1.5 text-center w-14">Sem.</th>
                <th className="border border-slate-400 px-1.5 py-1.5 text-left w-20">Kode TP</th>
                <th className="border border-slate-400 px-1.5 py-1.5 text-left w-28">Elemen CP</th>
                <th className="border border-slate-400 px-1.5 py-1.5 text-left">Tujuan Pembelajaran (ATP)</th>
                <th className="border border-slate-400 px-1.5 py-1.5 text-left w-32">Materi Pokok</th>
                <th className="border border-slate-400 px-1.5 py-1.5 text-center w-12">JP</th>
                <th className="border border-slate-400 px-1.5 py-1.5 text-left w-28">Profil Lulusan</th>
              </tr>
            </thead>
            <tbody>
              {draft.atpItems.map((it, idx) => (
                <tr key={it.id}>
                  <td className="border border-slate-400 px-1.5 py-1 text-center tabular-nums">{idx + 1}</td>
                  <td className="border border-slate-400 px-1.5 py-1 text-center">{it.semester}</td>
                  <td className="border border-slate-400 px-1.5 py-1 font-semibold font-mono">{it.kodeTp}</td>
                  <td className="border border-slate-400 px-1.5 py-1">{it.elemenCp}</td>
                  <td className="border border-slate-400 px-1.5 py-1">{it.tujuanPembelajaran}</td>
                  <td className="border border-slate-400 px-1.5 py-1">{it.materiPokok}</td>
                  <td className="border border-slate-400 px-1.5 py-1 text-center font-bold tabular-nums">{it.alokasiJp}</td>
                  <td className="border border-slate-400 px-1.5 py-1">{it.profilLulusan}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-bold">
                <td colSpan={6} className="border border-slate-400 px-2 py-1.5 text-right">
                  Total Alokasi JP (Sem. Ganjil: {ganjilTotalJp} JP · Sem. Genap: {genapTotalJp} JP)
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5 text-center tabular-nums">
                  {ganjilTotalJp + genapTotalJp}
                </td>
                <td className="border border-slate-400 px-1.5 py-1.5" />
              </tr>
            </tbody>
          </table>

          <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
            <div>
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-14" />
              <p className="font-bold underline">{db.config.kepalaSekolah || '-'}</p>
              <p>{formatNipLabel(db.config.nipKepalaSekolah)}</p>
            </div>
            <div>
              <p>{db.config.kota ? `${db.config.kota}, ` : ''}{formatPrintDateDMY()}</p>
              <p>Guru Mata Pelajaran</p>
              <div className="h-14" />
              <p className="font-bold underline">{draft.guruNama || '-'}</p>
              <p>{formatNipLabel(draft.guruNip)}</p>
            </div>
          </div>
        </div>
      )}

      {(mode === 'all' || mode === 'kktp') && (
        <div className="space-y-4">
          <KopSuratHeader
            config={db.config}
            compact
            extraLine={`${draft.subjectNama} · Kelas ${draft.tingkat} (${draft.fase}) · Tahun Ajaran ${draft.tahunAjaran}`}
          />
          <div className="text-center">
            <h2 className="text-sm font-bold uppercase tracking-wide">
              PENENTUAN KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Pendekatan: {draft.kktpMethod === 'rubrik_4_level' ? 'Rubrik 4 Level' : draft.kktpMethod === 'deskripsi_kriteria' ? 'Deskripsi Kriteria' : 'Interval Nilai Kuantitatif'} · Ambang Batas Ketuntasan: {draft.kktpThreshold}
            </p>
          </div>

          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 px-2 py-1.5 w-24 text-center">Interval Nilai</th>
                <th className="border border-slate-400 px-2 py-1.5 w-40 text-left">Predikat</th>
                <th className="border border-slate-400 px-2 py-1.5 w-24 text-center">Status</th>
                <th className="border border-slate-400 px-2 py-1.5 text-left">Tindak Lanjut (Remedial / Pengayaan)</th>
              </tr>
            </thead>
            <tbody>
              {draft.kktpIntervals.map((b) => (
                <tr key={b.id}>
                  <td className="border border-slate-400 px-2 py-1.5 text-center font-bold font-mono tabular-nums">{b.rentang}</td>
                  <td className="border border-slate-400 px-2 py-1.5 font-semibold">{b.predikat}</td>
                  <td className="border border-slate-400 px-2 py-1.5 text-center">{b.tuntas ? 'Tuntas' : 'Belum Tuntas'}</td>
                  <td className="border border-slate-400 px-2 py-1.5">{b.tindakLanjut}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {draft.kktpMethod === 'rubrik_4_level' ? (
            <table className="w-full border-collapse border border-slate-400 text-[10.5px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-1.5 py-1.5 text-left w-18">Kode TP</th>
                  <th className="border border-slate-400 px-1.5 py-1.5 text-left w-40">Tujuan Pembelajaran</th>
                  <th className="border border-slate-400 px-1.5 py-1.5 text-left">Perlu Bimbingan</th>
                  <th className="border border-slate-400 px-1.5 py-1.5 text-left">Cukup</th>
                  <th className="border border-slate-400 px-1.5 py-1.5 text-left">Baik (Tuntas)</th>
                  <th className="border border-slate-400 px-1.5 py-1.5 text-left">Sangat Baik</th>
                </tr>
              </thead>
              <tbody>
                {draft.atpItems.map((it) => (
                  <tr key={it.id}>
                    <td className="border border-slate-400 px-1.5 py-1 font-bold font-mono">{it.kodeTp}</td>
                    <td className="border border-slate-400 px-1.5 py-1">{it.tujuanPembelajaran}</td>
                    <td className="border border-slate-400 px-1.5 py-1">{it.rubrikPerluBimbingan}</td>
                    <td className="border border-slate-400 px-1.5 py-1">{it.rubrikCukup}</td>
                    <td className="border border-slate-400 px-1.5 py-1">{it.rubrikBaik}</td>
                    <td className="border border-slate-400 px-1.5 py-1">{it.rubrikSangatBaik}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1.5 w-10 text-center">No</th>
                  <th className="border border-slate-400 px-2 py-1.5 w-20 text-left">Kode TP</th>
                  <th className="border border-slate-400 px-2 py-1.5 w-36 text-left">Materi Pokok</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left">Indikator / Kriteria Ketercapaian (KKTP)</th>
                </tr>
              </thead>
              <tbody>
                {draft.atpItems.map((it, idx) => (
                  <tr key={it.id}>
                    <td className="border border-slate-400 px-2 py-1.5 text-center tabular-nums">{idx + 1}</td>
                    <td className="border border-slate-400 px-2 py-1.5 font-mono font-semibold">{it.kodeTp}</td>
                    <td className="border border-slate-400 px-2 py-1.5">{it.materiPokok}</td>
                    <td className="border border-slate-400 px-2 py-1.5">{it.kktpIndikator}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
            <div>
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-14" />
              <p className="font-bold underline">{db.config.kepalaSekolah || '-'}</p>
              <p>{formatNipLabel(db.config.nipKepalaSekolah)}</p>
            </div>
            <div>
              <p>{db.config.kota ? `${db.config.kota}, ` : ''}{formatPrintDateDMY()}</p>
              <p>Guru Mata Pelajaran</p>
              <div className="h-14" />
              <p className="font-bold underline">{draft.guruNama || '-'}</p>
              <p>{formatNipLabel(draft.guruNip)}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Screen UI */}
      <div className="space-y-6 no-print">
        {/* Header Bar */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-teal-700">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Perangkat Perencanaan Kurikulum Merdeka</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-slate-500">Kepka BSKAP 032/H/KR/2024</span>
              </div>
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                CP, Distribusi ATP & JP, KKTP & Cover Perangkat Guru
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Susun Capaian Pembelajaran, distribusikan menjadi ATP dan alokasi JP per semester, tetapkan kriteria KKTP, serta desain sampul perangkat siap cetak.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat CP/ATP Default</span>
              </button>

              <button
                type="button"
                onClick={() => openPrintPreview(subTab === 'cover' ? 'cover' : subTab === 'kktp' ? 'kktp' : 'all')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Pratinjau & Cetak</span>
              </button>

              <button
                type="button"
                disabled={exporting === 'pdf'}
                onClick={() => handleDownloadPdf('all')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {exporting === 'pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                <span>PDF</span>
              </button>

              <button
                type="button"
                disabled={exporting === 'docx'}
                onClick={handleDownloadDocx}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {exporting === 'docx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                <span>Word</span>
              </button>

              <button
                type="button"
                onClick={() => exportCpAtpKktpExcel(draft, db.config)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{editingPlanId ? 'Simpan Perubahan' : 'Simpan ke Cloud'}</span>
              </button>
            </div>
          </div>

          {/* Filter Strip: Mapel, Kelas, Guru Pengampu */}
          <div className="mt-5 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Mata Pelajaran
              </label>
              <select
                value={activeSubject?.id ?? ''}
                onChange={(e) => onChangeSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-teal-500"
              >
                {otherSchoolSubjects.length > 0 && assignedSubjects.length > 0 ? (
                  <>
                    <optgroup label="Mapel Diampu">
                      {assignedSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nama} ({s.kode})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Semua Mapel Sekolah">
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
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Tingkat Kelas & Fase
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['7', '8', '9'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTingkat(k)}
                    className={`py-2 text-xs font-semibold rounded-lg border transition-colors ${
                      tingkat === k
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Kelas {k}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Guru Pengampu (Master Data)
              </label>
              <select
                value={
                  masterTeachers.some((t) => normalizeTeacherName(t.nama) === normalizeTeacherName(draft.guruNama))
                    ? masterTeachers.find((t) => normalizeTeacherName(t.nama) === normalizeTeacherName(draft.guruNama))?.nama ?? ''
                    : '__custom__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') return;
                  const found = findMasterTeacherByName(db, val);
                  setDraft((prev) => ({
                    ...prev,
                    guruNama: found?.nama ?? val,
                    guruNip: found?.nip ?? prev.guruNip,
                  }));
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-teal-500"
              >
                {masterTeachers.map((t) => (
                  <option key={t.key} value={t.nama}>
                    {t.nama} {t.nip ? `· ${t.nip}` : ''}
                  </option>
                ))}
                <option value="__custom__">Input Manual Nama Guru...</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nama & NIP Tercetak
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={draft.guruNama}
                  onChange={(e) => setDraft((prev) => ({ ...prev, guruNama: e.target.value }))}
                  placeholder="Nama Guru"
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                />
                <input
                  type="text"
                  value={draft.guruNip}
                  onChange={(e) => setDraft((prev) => ({ ...prev, guruNip: e.target.value }))}
                  placeholder="NIP"
                  className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>
          </div>

          {/* Summary Telemetry Strip (no card sandwich, tabular numerals) */}
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
            <span>
              Elemen CP: <strong className="text-slate-900 tabular-nums">{draft.cpElemen.length}</strong>
            </span>
            <span>
              Total Butir TP (ATP): <strong className="text-slate-900 tabular-nums">{draft.atpItems.length}</strong>
            </span>
            <span>
              JP Semester Ganjil: <strong className="text-teal-700 tabular-nums">{ganjilTotalJp} JP</strong>
            </span>
            <span>
              JP Semester Genap: <strong className="text-sky-700 tabular-nums">{genapTotalJp} JP</strong>
            </span>
            <span>
              Total Tahunan: <strong className="text-slate-900 tabular-nums">{ganjilTotalJp + genapTotalJp} JP</strong>
            </span>
            <span>
              Ambang KKTP: <strong className="text-amber-700 tabular-nums">{draft.kktpThreshold}</strong>
            </span>
          </div>
        </section>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
          {(
            [
              { id: 'cp_atp', label: 'CP & Distribusi ATP + JP', icon: Layers },
              { id: 'kktp', label: 'Penentuan KKTP', icon: Award },
              { id: 'cover', label: 'Cover Perangkat Guru', icon: Palette },
              { id: 'arsip', label: `Arsip Tersimpan (${savedPlans.length})`, icon: FolderOpen },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: CP & DISTRIBUSI ATP + JP */}
        {subTab === 'cp_atp' && (
          <div className="space-y-6">
            {/* Capaian Pembelajaran Section */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    1. Capaian Pembelajaran (CP) — {draft.subjectNama} ({draft.fase})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {draft.referensiRegulasi}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddCpElement}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Elemen CP</span>
                </button>
              </div>

              <div className="space-y-3">
                {draft.cpElemen.map((el, idx) => (
                  <div
                    key={el.id}
                    className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="text-xs font-mono font-bold text-slate-500 tabular-nums">
                          #{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={el.nama}
                          onChange={(e) => handleUpdateCpElement(el.id, { nama: e.target.value })}
                          placeholder="Nama Elemen CP"
                          className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm font-semibold bg-white border border-slate-300 rounded-md focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCpElement(el.id)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md"
                        title="Hapus elemen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={el.deskripsi}
                      onChange={(e) => handleUpdateCpElement(el.id, { deskripsi: e.target.value })}
                      placeholder="Deskripsi lengkap Capaian Pembelajaran..."
                      className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-md focus:outline-hidden focus:ring-2 focus:ring-teal-500 leading-relaxed"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Distribusi CP menjadi ATP & Alokasi JP */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    2. Distribusi CP menjadi Alur Tujuan Pembelajaran (ATP) & Alokasi JP
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pecah elemen CP ke butir Tujuan Pembelajaran per semester lengkap dengan materi pokok, JP, dan Dimensi Profil Lulusan.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                    {(['ALL', 'Ganjil', 'Genap'] as const).map((sem) => (
                      <button
                        key={sem}
                        type="button"
                        onClick={() => setAtpFilterSem(sem)}
                        className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                          atpFilterSem === sem
                            ? 'bg-teal-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {sem === 'ALL' ? 'Semua Sem.' : sem}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddAtpItem(atpFilterSem === 'Genap' ? 'Genap' : 'Ganjil')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Baris TP</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs border-collapse min-w-[920px]">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-2.5 py-2.5 text-center w-10">No</th>
                      <th className="px-2.5 py-2.5 text-left w-24">Semester</th>
                      <th className="px-2.5 py-2.5 text-left w-28">Kode TP</th>
                      <th className="px-2.5 py-2.5 text-left w-40">Elemen CP</th>
                      <th className="px-2.5 py-2.5 text-left">Tujuan Pembelajaran (ATP)</th>
                      <th className="px-2.5 py-2.5 text-left w-44">Materi Pokok</th>
                      <th className="px-2.5 py-2.5 text-center w-20">JP</th>
                      <th className="px-2.5 py-2.5 text-left w-40">Profil Lulusan</th>
                      <th className="px-2.5 py-2.5 text-center w-24">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredAtpItems.map((it, idx) => (
                      <tr key={it.id} className="hover:bg-slate-50/70 align-top">
                        <td className="px-2.5 py-2 text-center font-mono text-slate-500 tabular-nums pt-3">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={it.semester}
                            onChange={(e) =>
                              handleUpdateAtpItem(it.id, {
                                semester: e.target.value === 'Genap' ? 'Genap' : 'Ganjil',
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                          >
                            <option value="Ganjil">Ganjil</option>
                            <option value="Genap">Genap</option>
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={it.kodeTp}
                            onChange={(e) => handleUpdateAtpItem(it.id, { kodeTp: e.target.value })}
                            className="w-full px-2 py-1.5 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-md"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={it.elemenCp}
                            onChange={(e) => handleUpdateAtpItem(it.id, { elemenCp: e.target.value })}
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                          >
                            {draft.cpElemen.map((el) => (
                              <option key={el.id} value={el.nama}>
                                {el.nama}
                              </option>
                            ))}
                            {!draft.cpElemen.some((el) => el.nama === it.elemenCp) && it.elemenCp && (
                              <option value={it.elemenCp}>{it.elemenCp}</option>
                            )}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <textarea
                            rows={2}
                            value={it.tujuanPembelajaran}
                            onChange={(e) =>
                              handleUpdateAtpItem(it.id, { tujuanPembelajaran: e.target.value })
                            }
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md leading-relaxed"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <textarea
                            rows={2}
                            value={it.materiPokok}
                            onChange={(e) =>
                              handleUpdateAtpItem(it.id, { materiPokok: e.target.value })
                            }
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={it.alokasiJp}
                            onChange={(e) =>
                              handleUpdateAtpItem(it.id, {
                                alokasiJp: Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 1))),
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs text-center font-bold font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={it.profilLulusan}
                            onChange={(e) =>
                              handleUpdateAtpItem(it.id, { profilLulusan: e.target.value })
                            }
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <div className="inline-flex items-center gap-1 pt-1">
                            <button
                              type="button"
                              onClick={() => handleMoveAtpItem(it.id, -1)}
                              className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                              title="Geser ke atas"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveAtpItem(it.id, 1)}
                              className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                              title="Geser ke bawah"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAtpItem(it.id)}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                              title="Hapus baris TP"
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
            </section>
          </div>
        )}

        {/* TAB 2: PENENTUAN KKTP */}
        {subTab === 'kktp' && (
          <div className="space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Pendekatan & Ambang Batas KKTP ({draft.subjectNama})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih pendekatan penentuan ketercapaian Kurikulum Merdeka beserta interval nilai dan rubrik per TP.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                    <label className="text-xs font-medium text-slate-600">
                      Ambang Ketuntasan:
                    </label>
                    <input
                      type="number"
                      min={40}
                      max={95}
                      value={draft.kktpThreshold}
                      onChange={(e) => handleUpdateThreshold(Number(e.target.value))}
                      className="w-16 px-2 py-1 text-xs font-mono font-bold text-center bg-white border border-slate-300 rounded-md tabular-nums"
                    />
                  </div>

                  <select
                    value={draft.kktpMethod}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        kktpMethod: e.target.value as KktpMethodType,
                      }))
                    }
                    className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="interval_nilai">Pendekatan Interval Nilai</option>
                    <option value="rubrik_4_level">Pendekatan Rubrik 4 Level</option>
                    <option value="deskripsi_kriteria">Pendekatan Deskripsi Kriteria</option>
                  </select>
                </div>
              </div>

              {/* 4-Tier Interval Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs border-collapse min-w-[680px]">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-left w-32">Interval Nilai</th>
                      <th className="px-3 py-2.5 text-left w-48">Predikat / Kategori</th>
                      <th className="px-3 py-2.5 text-center w-28">Status</th>
                      <th className="px-3 py-2.5 text-left">Tindak Lanjut (Remedial / Pengayaan)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {draft.kktpIntervals.map((band) => (
                      <tr key={band.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={band.rentang}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                kktpIntervals: prev.kktpIntervals.map((b) =>
                                  b.id === band.id ? { ...b, rentang: e.target.value } : b,
                                ),
                              }))
                            }
                            className="w-full px-2 py-1.5 font-mono font-bold text-center bg-white border border-slate-300 rounded-md tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={band.predikat}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                kktpIntervals: prev.kktpIntervals.map((b) =>
                                  b.id === band.id ? { ...b, predikat: e.target.value } : b,
                                ),
                              }))
                            }
                            className="w-full px-2 py-1.5 font-semibold bg-white border border-slate-300 rounded-md"
                          />
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                kktpIntervals: prev.kktpIntervals.map((b) =>
                                  b.id === band.id ? { ...b, tuntas: !b.tuntas } : b,
                                ),
                              }))
                            }
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border ${
                              band.tuntas
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {band.tuntas ? 'Tuntas' : 'Belum Tuntas'}
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={band.tindakLanjut}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                kktpIntervals: prev.kktpIntervals.map((b) =>
                                  b.id === band.id ? { ...b, tindakLanjut: e.target.value } : b,
                                ),
                              }))
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Per-TP KKTP Indicators & 4-Level Rubrics */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Indikator & Rubrik KKTP per Tujuan Pembelajaran
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sesuaikan kriteria ketuntasan untuk masing-masing TP. Kolom rubrik 4 level otomatis ikut dicetak saat pendekatan Rubrik dipilih.
                </p>
              </div>

              <div className="space-y-3">
                {draft.atpItems.map((it) => (
                  <div
                    key={it.id}
                    className="border border-slate-200 rounded-lg p-3.5 space-y-3 bg-slate-50/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-900">
                        <span className="font-mono text-teal-700 mr-2">{it.kodeTp}</span>
                        <span>{it.materiPokok}</span>
                        <span className="text-slate-400 mx-2">·</span>
                        <span className="text-slate-500">Sem. {it.semester}</span>
                      </div>
                      <span className="text-xs font-mono font-bold text-slate-600 tabular-nums">
                        {it.alokasiJp} JP
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{it.tujuanPembelajaran}</p>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Indikator / Deskripsi Kriteria Ketercapaian (KKTP)
                      </label>
                      <input
                        type="text"
                        value={it.kktpIndikator}
                        onChange={(e) =>
                          handleUpdateAtpItem(it.id, { kktpIndikator: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-rose-700 mb-1">
                          1. Perlu Bimbingan
                        </label>
                        <textarea
                          rows={2}
                          value={it.rubrikPerluBimbingan}
                          onChange={(e) =>
                            handleUpdateAtpItem(it.id, { rubrikPerluBimbingan: e.target.value })
                          }
                          className="w-full px-2 py-1.5 text-[11px] bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-amber-700 mb-1">
                          2. Cukup
                        </label>
                        <textarea
                          rows={2}
                          value={it.rubrikCukup}
                          onChange={(e) =>
                            handleUpdateAtpItem(it.id, { rubrikCukup: e.target.value })
                          }
                          className="w-full px-2 py-1.5 text-[11px] bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-teal-700 mb-1">
                          3. Baik (Tuntas)
                        </label>
                        <textarea
                          rows={2}
                          value={it.rubrikBaik}
                          onChange={(e) =>
                            handleUpdateAtpItem(it.id, { rubrikBaik: e.target.value })
                          }
                          className="w-full px-2 py-1.5 text-[11px] bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-700 mb-1">
                          4. Sangat Baik
                        </label>
                        <textarea
                          rows={2}
                          value={it.rubrikSangatBaik}
                          onChange={(e) =>
                            handleUpdateAtpItem(it.id, { rubrikSangatBaik: e.target.value })
                          }
                          className="w-full px-2 py-1.5 text-[11px] bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: COVER PERANGKAT GURU */}
        {subTab === 'cover' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Editor Panel */}
            <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Editor Sampul Perangkat Guru
                </h2>
                <button
                  type="button"
                  onClick={() => openPrintPreview('cover')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Pratinjau & Cetak Cover</span>
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Judul Utama Cover</label>
                  <input
                    type="text"
                    value={draft.cover.judulUtama}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        cover: { ...prev.cover, judulUtama: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Subjudul Perangkat</label>
                  <textarea
                    rows={2}
                    value={draft.cover.subJudul}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        cover: { ...prev.cover, subJudul: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Nama Instansi / Dinas</label>
                    <input
                      type="text"
                      value={draft.cover.namaInstansi}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, namaInstansi: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Nama Sekolah</label>
                    <input
                      type="text"
                      value={draft.cover.namaSekolah}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, namaSekolah: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Fase</label>
                    <input
                      type="text"
                      value={draft.cover.fase}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, fase: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Semester</label>
                    <input
                      type="text"
                      value={draft.cover.semesterLabel}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, semesterLabel: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Tahun Ajaran</label>
                    <input
                      type="text"
                      value={draft.cover.tahunAjaran}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, tahunAjaran: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Kepala Sekolah</label>
                    <input
                      type="text"
                      value={draft.cover.kepalaSekolah}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, kepalaSekolah: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">NIP Kepala Sekolah</label>
                    <input
                      type="text"
                      value={draft.cover.nipKepalaSekolah}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, nipKepalaSekolah: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Kota / Kabupaten</label>
                    <input
                      type="text"
                      value={draft.cover.kota}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, kota: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.cover.showKopLogos}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            cover: { ...prev.cover, showKopLogos: e.target.checked },
                          }))
                        }
                        className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span className="font-medium text-slate-700">Tampilkan Logo Dinas & Sekolah</span>
                    </label>
                  </div>
                </div>

                {/* Theme Selector */}
                <div>
                  <label className="block font-medium text-slate-700 mb-1.5">Tata Letak Sampul</label>
                  <div className="grid grid-cols-2 gap-2">
                    {COVER_THEME_OPTIONS.map((th) => {
                      const active = draft.cover.theme === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              cover: { ...prev.cover, theme: th.id as CoverLayoutTheme },
                            }))
                          }
                          className={`p-2.5 text-left rounded-lg border transition-colors ${
                            active
                              ? 'bg-teal-50 border-teal-500 text-teal-900'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="font-semibold text-xs">{th.label}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{th.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Palette */}
                <div>
                  <label className="block font-medium text-slate-700 mb-1.5">Warna Aksen Sampul</label>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(COVER_ACCENT_PALETTES) as CoverAccentColor[]).map((colorKey) => {
                      const pal = COVER_ACCENT_PALETTES[colorKey];
                      const active = draft.cover.accentColor === colorKey;
                      return (
                        <button
                          key={colorKey}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              cover: { ...prev.cover, accentColor: colorKey },
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                            active ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: pal.primaryHex }}
                          />
                          <span>{pal.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Supporting Cover Image Gallery */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="font-medium text-slate-700">
                      Gambar Pendukung Sampul
                    </label>
                    <button
                      type="button"
                      onClick={() => coverFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Unggah Gambar Sendiri</span>
                    </button>
                    <input
                      ref={coverFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleCoverUpload}
                      className="hidden"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {COVER_IMAGE_PRESETS.map((preset) => {
                      const active = draft.cover.imageKey === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              cover: { ...prev.cover, imageKey: preset.key },
                            }))
                          }
                          className={`rounded-lg border overflow-hidden text-left transition-all ${
                            active
                              ? 'border-teal-600 ring-2 ring-teal-500/30'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                            <img
                              src={preset.src}
                              alt={preset.label}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-1.5">
                            <p className="text-[11px] font-semibold text-slate-800 truncate">
                              {preset.label}
                            </p>
                          </div>
                        </button>
                      );
                    })}

                    {draft.cover.customImageDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            cover: { ...prev.cover, imageKey: 'custom' },
                          }))
                        }
                        className={`rounded-lg border overflow-hidden text-left ${
                          draft.cover.imageKey === 'custom'
                            ? 'border-teal-600 ring-2 ring-teal-500/30'
                            : 'border-slate-200'
                        }`}
                      >
                        <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                          <img
                            src={draft.cover.customImageDataUrl}
                            alt="Gambar Unggahan Guru"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-1.5">
                          <p className="text-[11px] font-semibold text-teal-700 truncate">
                            Gambar Kustom
                          </p>
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, imageKey: 'none' },
                        }))
                      }
                      className={`rounded-lg border p-2 flex flex-col items-center justify-center text-center min-h-[84px] ${
                        draft.cover.imageKey === 'none'
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      <Sparkles className="w-4 h-4 mb-1" />
                      <span className="text-[11px] font-semibold">Tanpa Gambar</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Catatan Bawah Cover</label>
                  <input
                    type="text"
                    value={draft.cover.catatanCover}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        cover: { ...prev.cover, catatanCover: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </section>

            {/* Live A4 Cover Preview */}
            <section className="xl:col-span-7 bg-slate-100 border border-slate-200 rounded-xl p-4 sm:p-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-600">
                  Pratinjau Langsung Halaman Sampul (A4)
                </span>
                <span className="text-xs text-slate-500">
                  Otomatis terhubung ke PDF & Word
                </span>
              </div>
              <div className="max-w-[680px] mx-auto shadow-lg rounded-md overflow-hidden">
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
            </section>
          </div>
        )}

        {/* TAB 4: ARSIP TERSIMPAN */}
        {subTab === 'arsip' && (
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Arsip Perangkat CP, ATP, KKTP & Cover di Cloud
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih perangkat yang tersimpan untuk memuat ulang ke editor, mencetak, atau menghapus arsip.
              </p>
            </div>

            {savedPlans.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-700">
                  Belum ada perangkat CP, ATP & KKTP yang disimpan ke cloud.
                </p>
                <p className="text-xs text-slate-500">
                  Sesuaikan CP, Distribusi ATP + JP, KKTP, dan Cover Perangkat lalu tekan tombol &ldquo;Simpan ke Cloud&rdquo;.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {savedPlans.map((plan) => {
                  const totalJp = plan.atpItems.reduce((a, b) => a + (Number(b.alokasiJp) || 0), 0);
                  const canDelete =
                    currentUser.role === 'kurikulum' || plan.guruUid === currentUser.id;
                  return (
                    <div
                      key={plan.id}
                      className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-teal-300 transition-colors"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-teal-700">
                            Kelas {plan.tingkat} · {plan.tahunAjaran}
                          </span>
                          <span className="tabular-nums">{totalJp} JP</span>
                        </div>
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          {plan.subjectNama}
                        </h3>
                        <p className="text-xs text-slate-600">
                          Guru: {plan.guruNama} · KKTP {plan.kktpThreshold} · {plan.atpItems.length} TP
                        </p>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => handleLoadSavedPlan(plan)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Muat ke Editor</span>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteCandidate(plan)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg"
                            title="Hapus arsip"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Print Preview Modal */}
      <PrintPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Pratinjau Perangkat: ${draft.subjectNama} (Kelas ${draft.tingkat})`}
        subtitle={`${db.config.namaSekolah} · Tahun Ajaran ${draft.tahunAjaran}`}
        paperOrientation="portrait"
        onPrintNow={() => window.print()}
        onDownloadPdf={() => handleDownloadPdf(previewMode)}
      >
        <div className="mb-4 pb-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 no-print">
          <span className="text-xs font-semibold text-slate-700">
            Bagian Dokumen yang Ditampilkan:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Lengkap (Cover + CP + ATP + KKTP)' },
                { id: 'cover', label: 'Cover Perangkat Saja' },
                { id: 'cp_atp', label: 'CP & Distribusi ATP + JP' },
                { id: 'kktp', label: 'Penentuan KKTP' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPreviewMode(m.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
                  previewMode === m.id
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {renderPrintableBody(previewMode)}
      </PrintPreviewModal>

      {/* Hidden Print Layer */}
      <div className="hidden print:block">{renderPrintableBody(previewMode)}</div>

      {/* Confirm Delete Archive Dialog */}
      <ConfirmDialog
        open={Boolean(deleteCandidate)}
        title="Hapus Arsip CP, ATP & KKTP?"
        message={`Arsip perangkat ${deleteCandidate?.subjectNama ?? ''} Kelas ${deleteCandidate?.tingkat ?? ''} akan dihapus permanen dari cloud.`}
        confirmLabel="Hapus Permanen"
        danger
        onCancel={() => setDeleteCandidate(null)}
        onConfirm={async () => {
          if (!deleteCandidate) return;
          const targetId = deleteCandidate.id;
          setDeleteCandidate(null);
          await onDeletePlan(targetId);
          if (editingPlanId === targetId) setEditingPlanId(undefined);
        }}
      />
    </div>
  );
}
