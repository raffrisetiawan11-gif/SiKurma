import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  BookOpenCheck,
  CalendarCheck2,
  ClipboardCheck,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  NotebookPen,
  SlidersHorizontal,
} from 'lucide-react';
import { auth, googleProvider } from './firebase.ts';
import {
  StaffAccessError,
  addAssessmentDoc,
  addClassDoc,
  addStudentDoc,
  addSubjectDoc,
  applyAssessmentTemplateDoc,
  applyKatrolDoc,
  bulkAddStudentsDoc,
  createStaffInviteDoc,
  deleteActivityJournalDoc,
  deleteActivityProgramDoc,
  deleteAssessmentDoc,
  deleteClassDoc,
  deleteCpAtpKktpPlanDoc,
  deleteProtaPromesPlanDoc,
  deleteSkDocumentDoc,
  deleteStaffInviteDoc,
  deleteStudentDoc,
  deleteSubjectDoc,
  deleteSupervisionReviewDoc,
  deleteTeacherJournalDoc,
  deleteTeachingModuleDoc,
  ensureInitialFirestoreDatabase,
  reorderClassStudentsDoc,
  reorderSubjectsDoc,
  resetClassAbsenAlphabeticalDoc,
  resetKatrolDoc,
  resolveSignedInStaff,
  saveActivityAttendanceDoc,
  saveActivityJournalDoc,
  saveActivityProgramDoc,
  saveCpAtpKktpPlanDoc,
  saveDailyAttendanceDoc,
  saveGradesBatchDoc,
  saveProtaPromesPlanDoc,
  savePtsMetaBatchDoc,
  saveSkDocumentDoc,
  saveSupervisionReviewDoc,
  saveTeacherJournalDoc,
  saveTeachingModuleDoc,
  saveTimetableDoc,
  seedFullDatabaseToFirestore,
  subscribeSchoolState,
  syncAllTeachersToCatalogDoc,
  toggleSubmitSubjectDoc,
  updateAssessmentDoc,
  updateClassDoc,
  updateSchoolConfigDoc,
  updateStaffInviteDoc,
  updateStudentDoc,
  updateSubjectDoc,
  updateSubjectWeightsDoc,
} from './services/firestoreSync.ts';
import type {
  ActiveTab,
  AssessmentColumn,
  Classroom,
  DatabaseState,
  KatrolMethod,
  KatrolParams,
  RoleMode,
  SchoolConfig,
  Student,
  Subject,
  UserAccount,
} from './types/curriculum.ts';
import { AbsensiWaliView } from './components/AbsensiWaliView.tsx';
import { BankSoalView } from './components/BankSoalView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { GradebookView } from './components/GradebookView.tsx';
import { JadwalPelajaranView } from './components/JadwalPelajaranView.tsx';
import { JurnalGuruView } from './components/JurnalGuruView.tsx';
import { KatrolView } from './components/KatrolView.tsx';
import { LegerView } from './components/LegerView.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { KokurikulerEkstraView } from './components/KokurikulerEkstraView.tsx';
import { MasterDataView } from './components/MasterDataView.tsx';
import { ModulAjarView } from './components/ModulAjarView.tsx';
import { PerangkatTerpaduView } from './components/PerangkatTerpaduView.tsx';
import { RaporPtsView } from './components/RaporPtsView.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { SkDokumenView } from './components/SkDokumenView.tsx';
import { SupervisiKepsekView } from './components/SupervisiKepsekView.tsx';
import { ToastContainer, type ToastMessage } from './components/UiPrimitives.tsx';
import { SIKURMA_BRAND_NAME, SIKURMA_MASCOT_SRC } from './constants/branding.ts';
import { splitUnifiedDraftToSavePayloads } from './utils/perangkatTerpaduData.ts';
import {
  getAllowedSubjectsForUser,
  resolveValidClassSubjectPair,
} from './utils/teachingAssignments.ts';

export default function App() {
  const [db, setDb] = useState<DatabaseState | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [roleMode, setRoleMode] = useState<RoleMode>('kurikulum');
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [inputNilaiSubTab, setInputNilaiSubTab] = useState<'gradebook' | 'katrol'>('gradebook');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavigateTab = useCallback((tab: ActiveTab) => {
    if (tab === 'katrol_nilai') {
      setInputNilaiSubTab('katrol');
      setActiveTab('input_nilai');
      return;
    }
    if (tab === 'input_nilai') {
      setInputNilaiSubTab('gradebook');
    }
    setActiveTab(tab);
  }, []);

  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const unsubscribeSchoolRef = useRef<(() => void) | null>(null);
  const greetedUidRef = useRef<string | null>(null);
  const currentUserRef = useRef<UserAccount | null>(null);
  const dbRef = useRef<DatabaseState | null>(null);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const pushToast = useCallback(
    (type: ToastMessage['type'], text: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, text }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyLoadedState = useCallback((data: DatabaseState) => {
    dbRef.current = data;
    setDb(data);
    const activeUser = currentUserRef.current;

    if (activeUser?.role === 'guru') {
      setSelectedClassId((prevClass) => {
        if (data.classes.some((c) => c.id === prevClass)) return prevClass;
        if (
          activeUser.waliClassId &&
          data.classes.some((c) => c.id === activeUser.waliClassId)
        ) {
          return activeUser.waliClassId;
        }
        const pair = resolveValidClassSubjectPair(
          activeUser,
          data.classes,
          data.subjects,
        );
        return pair.classId || data.classes[0]?.id || '';
      });

      setSelectedSubjectId((prevSub) => {
        const allowedSubs = getAllowedSubjectsForUser(activeUser, data.subjects);
        if (allowedSubs.some((s) => s.id === prevSub)) return prevSub;
        const pair = resolveValidClassSubjectPair(
          activeUser,
          data.classes,
          data.subjects,
        );
        return pair.subjectId || allowedSubs[0]?.id || '';
      });
      return;
    }

    setSelectedClassId((prev) => {
      if (data.classes.some((c) => c.id === prev)) return prev;
      return data.classes[0]?.id ?? '';
    });

    setSelectedSubjectId((prev) => {
      if (data.subjects.some((s) => s.id === prev)) return prev;
      return data.subjects[0]?.id ?? '';
    });
  }, []);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubscribeSchoolRef.current) {
        unsubscribeSchoolRef.current();
        unsubscribeSchoolRef.current = null;
      }

      if (!fbUser) {
        setCurrentUser(null);
        setDb(null);
        greetedUidRef.current = null;
        setAuthenticating(false);
        setAuthReady(true);
        return;
      }

      setAuthenticating(true);
      setAuthError(null);

      try {
        const resolved = await resolveSignedInStaff(fbUser);
        await ensureInitialFirestoreDatabase(
          fbUser,
          resolved.user.role === 'kurikulum',
        );

        currentUserRef.current = resolved.user;
        setCurrentUser(resolved.user);
        setRoleMode(resolved.user.role);

        if (resolved.user.role === 'kepala_sekolah') {
          setActiveTab('supervisi_kepsek');
        } else if (resolved.user.role === 'guru') {
          setActiveTab((prev) =>
            prev === 'master_data' || prev === 'supervisi_kepsek'
              ? 'input_nilai'
              : prev,
          );
          if (resolved.user.subjectIds.length > 0) {
            setSelectedSubjectId(resolved.user.subjectIds[0]);
          }
          if (resolved.user.waliClassId) {
            setSelectedClassId(resolved.user.waliClassId);
          }
        }

        unsubscribeSchoolRef.current = subscribeSchoolState({
          currentUser: resolved.user,
          inviteId: resolved.inviteId,
          onStateChange: applyLoadedState,
          onUserChange: (nextUser) => {
            currentUserRef.current = nextUser;
            setCurrentUser(nextUser);
            setRoleMode((prev) =>
              nextUser.role === 'kurikulum' ? prev : nextUser.role,
            );
            if (nextUser.role === 'kepala_sekolah') {
              const allowedKepsekTabs: ActiveTab[] = [
                'supervisi_kepsek',
                'sk_dokumen',
                'dashboard',
                'jurnal_guru',
                'rekap_leger',
                'jadwal_pelajaran',
                'kokurikuler_ekstra',
                'rapor_pts',
              ];
              setActiveTab((prev) =>
                allowedKepsekTabs.includes(prev) ? prev : 'supervisi_kepsek',
              );
            } else if (nextUser.role === 'guru') {
              const isActCoord =
                nextUser.isKokurikulerCoordinator === true ||
                nextUser.isEkstrakurikulerCoordinator === true;
              setActiveTab((prev) =>
                prev === 'master_data' ||
                prev === 'supervisi_kepsek' ||
                (prev === 'kokurikuler_ekstra' && !isActCoord)
                  ? 'input_nilai'
                  : prev,
              );
              const currentSubjects = dbRef.current?.subjects ?? [];
              if (currentSubjects.length > 0) {
                const allowedSubs = getAllowedSubjectsForUser(
                  nextUser,
                  currentSubjects,
                );
                setSelectedSubjectId((prev) =>
                  allowedSubs.some((s) => s.id === prev)
                    ? prev
                    : (allowedSubs[0]?.id ?? ''),
                );
              } else if (nextUser.subjectIds.length > 0) {
                setSelectedSubjectId((prev) =>
                  nextUser.subjectIds.includes(prev) ? prev : nextUser.subjectIds[0],
                );
              } else {
                setSelectedSubjectId('');
              }
            }
          },
          onRevoked: async (reason) => {
            setAuthError(reason);
            await signOut(auth);
          },
          onError: (err) => {
            setFatalError(err);
          },
        });

        if (greetedUidRef.current !== resolved.user.id) {
          greetedUidRef.current = resolved.user.id;
          pushToast('success', `Selamat datang, ${resolved.user.nama}.`);
        }
      } catch (err) {
        if (err instanceof StaffAccessError) {
          setAuthError(err.message);
          await signOut(auth);
        } else {
          const raw = err instanceof Error ? err.message : String(err);
          let friendly = raw;
          try {
            const parsed = JSON.parse(raw) as {
              error?: string;
              operationType?: string;
              path?: string | null;
            };
            if (parsed?.error) {
              if (parsed.error.toLowerCase().includes('missing or insufficient permissions')) {
                friendly = `Gagal memverifikasi akses akun guru (${parsed.operationType ?? 'read'}: ${parsed.path ?? '-'}). Pastikan akun Anda terdaftar aktif di Urusan Kurikulum dan coba masuk kembali.`;
              } else {
                friendly = parsed.error;
              }
            }
          } catch {
            // Keep raw error message
          }
          setAuthError(friendly);
          try {
            await signOut(auth);
          } catch {
            // Ignore signOut failure
          }
        }
      } finally {
        setAuthenticating(false);
        setAuthReady(true);
      }
    });

    return () => {
      unsubAuth();
      if (unsubscribeSchoolRef.current) {
        unsubscribeSchoolRef.current();
        unsubscribeSchoolRef.current = null;
      }
    };
  }, [applyLoadedState, pushToast]);

  if (fatalError) {
    throw fatalError;
  }

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setAuthenticating(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Jendela login Google ditutup sebelum selesai. Silakan coba kembali.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Browser memblokir jendela login Google. Izinkan pop-up untuk situs ini.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError('Domain situs ini belum terdaftar di Firebase Authentication (Authorized Domains). Hubungi pengelola aplikasi.');
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Koneksi internet bermasalah saat menghubungi Google Login. Periksa jaringan Anda lalu coba lagi.');
      } else if (code === 'auth/user-disabled') {
        setAuthError('Akun Google ini dinonaktifkan oleh administrator Firebase.');
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.',
        );
      }
      setAuthenticating(false);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    setAuthError(null);
    setRoleMode('kurikulum');
    setActiveTab('dashboard');
    setMobileMenuOpen(false);
    await signOut(auth);
  }, []);

  const runMutation = async (
    action: () => Promise<void>,
    successMsg?: string,
  ): Promise<void> => {
    try {
      await action();
      if (successMsg) pushToast('success', successMsg);
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Operasi gagal diproses.';
      let friendly = raw;
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed?.error) {
          if (parsed.error.toLowerCase().includes('missing or insufficient permissions')) {
            setFatalError(err instanceof Error ? err : new Error(raw));
            return;
          }
          friendly = parsed.error;
        }
      } catch {
        // Non-JSON validation error (e.g., duplicate email)
      }
      pushToast('error', friendly);
      throw err;
    }
  };

  const handleChangeRoleMode = (nextRole: RoleMode) => {
    if (currentUser?.role !== 'kurikulum') return;
    setRoleMode(nextRole);
    if (
      nextRole === 'guru' &&
      (activeTab === 'master_data' || activeTab === 'supervisi_kepsek')
    ) {
      setActiveTab('input_nilai');
    }
  };

  if (!authReady || (authenticating && !currentUser)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EFF6F8] p-6">
        <div className="w-full max-w-xs bg-white border border-slate-200/80 rounded-3xl p-7 text-center shadow-sm space-y-4">
          <div className="w-24 h-24 mx-auto rounded-2xl bg-white p-1 border border-slate-100 shadow-xs">
            <img
              src={SIKURMA_MASCOT_SRC}
              alt="Memuat SiKurma"
              className="w-full h-full object-contain animate-pulse"
            />
          </div>
          <div className="space-y-1">
            <p className="font-display text-base font-bold text-[#142D45]">
              {SIKURMA_BRAND_NAME}
            </p>
            <p className="text-xs text-slate-500">Menghubungkan ke data cloud sekolah...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginScreen
          authenticating={authenticating}
          errorMsg={authError}
          onGoogleSignIn={handleGoogleSignIn}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (!db) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EFF6F8] p-6">
        <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-3xl p-7 text-center shadow-sm space-y-4">
          <div className="w-20 h-20 mx-auto rounded-2xl bg-white p-1 border border-slate-100 shadow-xs">
            <img
              src={SIKURMA_MASCOT_SRC}
              alt="SiKurma"
              className="w-full h-full object-contain animate-pulse"
            />
          </div>
          <h2 className="font-display text-lg font-bold text-[#142D45]">
            Menyiapkan Data Cloud Sekolah...
          </h2>
          {currentUser.role === 'guru' || currentUser.role === 'kepala_sekolah' ? (
            <p className="text-sm text-slate-600 leading-relaxed">
              Database sekolah belum diinisialisasi. Minta admin Urusan Kurikulum masuk terlebih dahulu untuk mengaktifkan data sekolah pertama kali.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="h-3.5 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-3.5 w-3/4 mx-auto bg-slate-100 rounded animate-pulse" />
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Keluar
          </button>
        </div>
      </div>
    );
  }

  const effectiveRole: RoleMode =
    currentUser.role === 'kurikulum' ? roleMode : currentUser.role;

  const tabLabels: Record<ActiveTab, string> = {
    supervisi_kepsek: 'Supervisi & Persetujuan Kepala Sekolah',
    sk_dokumen: 'SK Pembagian Tugas & Surat Tugas',
    dashboard: 'Beranda & Pemantauan',
    input_nilai:
      inputNilaiSubTab === 'katrol'
        ? 'Input Nilai · Katrol Nilai Siswa'
        : 'Input Nilai Guru Mapel',
    jurnal_guru: 'Jurnal Harian Mengajar',
    modul_ajar: 'Generator Modul Ajar SMP (Fase D)',
    bank_soal: 'Pembuatan Soal, Kisi-Kisi & Rubrik (AI)',
    jadwal_pelajaran: 'Jadwal Pelajaran Anti-Bentrok',
    prota_promes: 'Perangkat Terpadu (CP, ATP, Prota, Promes & KKTP)',
    cp_atp_kktp: 'Perangkat Terpadu (CP, ATP, Prota, Promes & KKTP)',
    rekap_leger: 'Rekap & Leger Nilai',
    absensi_wali: 'Absensi & Catatan Wali Kelas',
    kokurikuler_ekstra: 'Absensi & Jurnal Kokurikuler / Ekstrakurikuler',
    rapor_pts: 'Rapor Tengah Semester (PTS / STS)',
    katrol_nilai: 'Input Nilai · Katrol Nilai Siswa',
    master_data: 'Master Data',
  };

  return (
    <div className="min-h-screen flex text-slate-900 app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleNavigateTab}
        roleMode={effectiveRole}
        onChangeRoleMode={handleChangeRoleMode}
        config={db.config}
        currentUser={currentUser}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <div
          aria-hidden="true"
          className="h-1 w-full brand-ribbon sticky top-0 z-30 no-print"
        />
        <header className="h-14 bg-white/92 backdrop-blur-md border-b border-slate-200/80 px-3.5 sm:px-8 flex items-center justify-between gap-3 sticky top-1 z-30 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center -ml-2 text-slate-600 hover:text-[#0D737D] rounded-lg"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src={SIKURMA_MASCOT_SRC}
              alt="Logo SiKurma"
              className="lg:hidden w-8 h-8 rounded-lg object-contain bg-white border border-slate-200/80 shrink-0"
            />
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-slate-500 truncate">
              <span className="font-semibold text-[#0D737D] whitespace-nowrap truncate max-w-[115px] sm:max-w-none">
                {effectiveRole === 'kurikulum'
                  ? 'Kurikulum'
                  : effectiveRole === 'kepala_sekolah'
                    ? 'Kepala Sekolah'
                    : currentUser.nama}
              </span>
              <span aria-hidden="true" className="text-slate-300">/</span>
              <span className="text-[#142D45] font-semibold truncate">
                {tabLabels[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-500 shrink-0">
            <span className="hidden sm:inline whitespace-nowrap">
              {db.config.namaSekolah} · {db.config.tahunAjaran} ({db.config.semester})
            </span>
          </div>
        </header>

        <main className="flex-1 px-3.5 pt-4 pb-24 sm:p-8 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'supervisi_kepsek' &&
            (effectiveRole === 'kurikulum' ||
              effectiveRole === 'kepala_sekolah') && (
              <SupervisiKepsekView
                db={db}
                currentUser={currentUser}
                onSaveReview={(payload) =>
                  runMutation(async () => {
                    await saveSupervisionReviewDoc(payload, currentUser);
                  }, payload.status === 'disetujui'
                    ? 'Persetujuan supervisi berhasil disimpan.'
                    : 'Catatan revisi telah dikirim ke guru pengampu.')
                }
                onDeleteReview={(reviewId) =>
                  runMutation(
                    () => deleteSupervisionReviewDoc(reviewId),
                    'Status supervisi dikembalikan ke Menunggu Review.',
                  )
                }
                onNotify={pushToast}
              />
            )}

          {activeTab === 'sk_dokumen' && (
            <SkDokumenView
              db={db}
              roleMode={effectiveRole}
              currentUser={currentUser}
              onSaveDocument={(payload) =>
                runMutation(async () => {
                  await saveSkDocumentDoc(payload, currentUser);
                }, payload.id
                  ? 'Perubahan dokumen SK / Surat Tugas berhasil disimpan.'
                  : 'Dokumen SK / Surat Tugas berhasil diunggah dan dibagikan.')
              }
              onDeleteDocument={(docId) =>
                runMutation(
                  () => deleteSkDocumentDoc(docId),
                  'Dokumen SK / Surat Tugas berhasil dihapus.',
                )
              }
              onNotify={pushToast}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              db={db}
              roleMode={effectiveRole}
              currentUser={currentUser}
              onNavigateTab={handleNavigateTab}
              onNavigateToGradebook={(classId, subjectId) => {
                if (effectiveRole === 'kepala_sekolah') {
                  setActiveTab('supervisi_kepsek');
                  return;
                }
                setSelectedClassId(classId);
                setSelectedSubjectId(subjectId);
                setInputNilaiSubTab('gradebook');
                setActiveTab('input_nilai');
              }}
            />
          )}

          {activeTab === 'input_nilai' && (
            <div className="space-y-4">
              {(effectiveRole === 'kurikulum' || effectiveRole === 'guru') && (
                <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-2xs no-print">
                  <button
                    type="button"
                    onClick={() => setInputNilaiSubTab('gradebook')}
                    className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      inputNilaiSubTab === 'gradebook'
                        ? 'bg-sky-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <BookOpenCheck className="w-4 h-4" />
                    <span>Input Nilai</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputNilaiSubTab('katrol')}
                    className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      inputNilaiSubTab === 'katrol'
                        ? 'bg-violet-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>Katrol Nilai</span>
                  </button>
                </div>
              )}

              {(effectiveRole === 'kurikulum' || effectiveRole === 'guru') &&
              inputNilaiSubTab === 'katrol' ? (
                <KatrolView
                  db={db}
                  currentUser={currentUser}
                  selectedClassId={selectedClassId}
                  selectedSubjectId={selectedSubjectId}
                  onChangeClass={setSelectedClassId}
                  onChangeSubject={setSelectedSubjectId}
                  onApplyKatrol={(payload: {
                    classId: string;
                    subjectId: string;
                    metode: KatrolMethod;
                    params: KatrolParams;
                    updates: Array<{ studentId: string; katrolScore: number | null }>;
                    avgBefore: number;
                    avgAfter: number;
                  }) =>
                    runMutation(
                      () =>
                        applyKatrolDoc(
                          {
                            ...payload,
                            appliedBy: currentUser.nama || db.config.wakaKurikulum,
                            writeAuditLog: currentUser.role === 'kurikulum',
                          },
                          db,
                        ),
                      'Katrol nilai berhasil diterapkan ke Leger.',
                    )
                  }
                  onResetKatrol={(classId, subjectId) =>
                    runMutation(
                      () => resetKatrolDoc(classId, subjectId, db),
                      'Nilai dikembalikan ke nilai murni asli.',
                    )
                  }
                />
              ) : (
                <GradebookView
                  db={db}
                  currentUser={currentUser}
                  selectedClassId={selectedClassId}
                  selectedSubjectId={selectedSubjectId}
                  onChangeClass={setSelectedClassId}
                  onChangeSubject={setSelectedSubjectId}
                  onSaveGrades={(classId, subjectId, records, options) =>
                    runMutation(
                      () => saveGradesBatchDoc(classId, subjectId, records, db),
                      options?.silent
                        ? undefined
                        : 'Nilai siswa berhasil disimpan ke cloud.',
                    )
                  }
                  onAddAssessment={(
                    payload: Omit<AssessmentColumn, 'id'> & {
                      applyToAllClasses?: boolean;
                    },
                  ) =>
                    runMutation(
                      () => addAssessmentDoc(payload, db),
                      payload.applyToAllClasses
                        ? 'Komponen penilaian ditambahkan ke seluruh kelas.'
                        : 'Komponen penilaian ditambahkan.',
                    )
                  }
                  onApplyDefaultAssessments={(payload) =>
                    runMutation(
                      () => applyAssessmentTemplateDoc(payload, db),
                      'Komponen penilaian standar (TP 1–2, LM 1–2, SAS) berhasil dibuat.',
                    )
                  }
                  onUpdateAssessment={(id, payload) =>
                    runMutation(
                      () => updateAssessmentDoc(id, payload, db),
                      'Komponen penilaian diperbarui.',
                    )
                  }
                  onDeleteAssessment={(id) =>
                    runMutation(
                      () => deleteAssessmentDoc(id, db),
                      'Komponen penilaian dihapus.',
                    )
                  }
                  onToggleSubmit={(subjectId, classId, submitted) =>
                    runMutation(
                      () => toggleSubmitSubjectDoc(subjectId, classId, submitted, db),
                      submitted
                        ? 'Nilai kelas telah disetor ke Urusan Kurikulum.'
                        : 'Status setoran dibuka kembali ke draf.',
                    )
                  }
                  onUpdateSubjectWeights={(subjectId, weights) =>
                    runMutation(
                      () => updateSubjectWeightsDoc(subjectId, weights, db),
                      'KKTP & bobot penilaian mata pelajaran berhasil diperbarui.',
                    )
                  }
                />
              )}
            </div>
          )}

          {activeTab === 'jurnal_guru' && (
            <JurnalGuruView
              db={db}
              currentUser={currentUser}
              selectedClassId={selectedClassId}
              selectedSubjectId={selectedSubjectId}
              onChangeClass={setSelectedClassId}
              onChangeSubject={setSelectedSubjectId}
              onSaveJournal={(payload) =>
                runMutation(
                  () => saveTeacherJournalDoc(payload, currentUser, db),
                  payload.id
                    ? 'Perubahan jurnal mengajar berhasil disimpan.'
                    : 'Jurnal mengajar tatap muka berhasil disimpan ke cloud.',
                )
              }
              onDeleteJournal={(journalId) =>
                runMutation(
                  () => deleteTeacherJournalDoc(journalId),
                  'Catatan jurnal mengajar dihapus.',
                )
              }
              onNotify={pushToast}
            />
          )}

          {activeTab === 'modul_ajar' && (
            <ModulAjarView
              db={db}
              currentUser={currentUser}
              selectedSubjectId={selectedSubjectId}
              onChangeSubject={setSelectedSubjectId}
              onSaveModule={async (payload) => {
                try {
                  const id = await saveTeachingModuleDoc(payload, currentUser, db);
                  pushToast(
                    'success',
                    payload.id
                      ? 'Perubahan Modul Ajar berhasil disimpan & disinkronkan ke Bank TP.'
                      : 'Modul Ajar berhasil disimpan ke arsip & disinkronkan ke Bank TP Fase D.',
                  );
                  return id;
                } catch (err) {
                  pushToast(
                    'error',
                    err instanceof Error ? err.message : 'Gagal menyimpan Modul Ajar.',
                  );
                  throw err;
                }
              }}
              onDeleteModule={(moduleId) =>
                runMutation(
                  () => deleteTeachingModuleDoc(moduleId),
                  'Arsip Modul Ajar dihapus dari cloud.',
                )
              }
              onNotify={pushToast}
            />
          )}

          {activeTab === 'bank_soal' && (
            <BankSoalView
              db={db}
              currentUser={currentUser}
              selectedSubjectId={selectedSubjectId}
              onNotify={pushToast}
            />
          )}

          {activeTab === 'jadwal_pelajaran' && (
            <JadwalPelajaranView
              db={db}
              roleMode={effectiveRole}
              currentUser={currentUser}
              selectedClassId={selectedClassId}
              onChangeClass={setSelectedClassId}
              onSaveTimetable={(timetable) =>
                runMutation(
                  () => saveTimetableDoc(timetable, currentUser, db),
                )
              }
              onNotify={pushToast}
            />
          )}

          {(activeTab === 'prota_promes' || activeTab === 'cp_atp_kktp') && (
            <PerangkatTerpaduView
              db={db}
              roleMode={effectiveRole}
              currentUser={currentUser}
              selectedSubjectId={selectedSubjectId}
              onChangeSubject={setSelectedSubjectId}
              onSaveUnified={async (unifiedDraft) => {
                try {
                  const { protaPayload, cpAtpKktpPayload } =
                    splitUnifiedDraftToSavePayloads(unifiedDraft);
                  const [protaPlanId, cpPlanId] = await Promise.all([
                    saveProtaPromesPlanDoc(protaPayload, currentUser, db),
                    saveCpAtpKktpPlanDoc(cpAtpKktpPayload, currentUser, db),
                  ]);
                  pushToast(
                    'success',
                    'Seluruh perangkat (Cover, CP, ATP, Pekan Efektif, Prota, Promes & KKTP) tersinkron & tersimpan ke cloud.',
                  );
                  return { protaPlanId, cpPlanId };
                } catch (err) {
                  pushToast(
                    'error',
                    err instanceof Error
                      ? err.message
                      : 'Gagal menyimpan perangkat pembelajaran terpadu.',
                  );
                  throw err;
                }
              }}
              onDeleteUnified={async ({ protaPlanId, cpPlanId }) => {
                await runMutation(async () => {
                  const tasks: Array<Promise<void>> = [];
                  if (protaPlanId) tasks.push(deleteProtaPromesPlanDoc(protaPlanId));
                  if (cpPlanId) tasks.push(deleteCpAtpKktpPlanDoc(cpPlanId));
                  await Promise.all(tasks);
                }, 'Arsip perangkat terpadu berhasil dihapus dari cloud.');
              }}
              onNotify={pushToast}
            />
          )}

          {activeTab === 'rekap_leger' && (
            <LegerView
              db={db}
              selectedClassId={selectedClassId}
              onChangeClass={setSelectedClassId}
            />
          )}

          {activeTab === 'absensi_wali' && (
            <AbsensiWaliView
              db={db}
              currentUser={currentUser}
              selectedClassId={selectedClassId}
              onChangeClass={setSelectedClassId}
              onBatchSavePtsMeta={(records, options) =>
                runMutation(
                  () => savePtsMetaBatchDoc(records, db),
                  options?.silent
                    ? undefined
                    : 'Seluruh data absensi & catatan wali kelas berhasil disimpan.',
                )
              }
              onSaveDailyAttendance={(payload) =>
                runMutation(
                  () => saveDailyAttendanceDoc(payload, currentUser, db),
                  `Absensi harian tanggal ${payload.tanggal} berhasil disimpan ke cloud.`,
                )
              }
              onOpenRaporPts={() => setActiveTab('rapor_pts')}
            />
          )}

          {activeTab === 'kokurikuler_ekstra' && (
            <KokurikulerEkstraView
              db={db}
              currentUser={currentUser}
              roleMode={effectiveRole}
              onSaveAttendance={(payload) =>
                runMutation(
                  async () => {
                    await saveActivityAttendanceDoc(payload, currentUser);
                  },
                  `Absensi ${payload.programNama} (${payload.tanggal}) berhasil disimpan.`,
                )
              }
              onSaveJournal={(payload) =>
                runMutation(
                  async () => {
                    await saveActivityJournalDoc(payload, currentUser);
                  },
                  payload.id
                    ? 'Jurnal kegiatan berhasil diperbarui.'
                    : 'Jurnal kegiatan baru berhasil disimpan.',
                )
              }
              onDeleteJournal={(journalId) =>
                runMutation(
                  () => deleteActivityJournalDoc(journalId),
                  'Jurnal kegiatan berhasil dihapus.',
                )
              }
              onNotify={pushToast}
            />
          )}

          {activeTab === 'rapor_pts' && (
            <RaporPtsView
              db={db}
              currentUser={currentUser}
              selectedClassId={selectedClassId}
              onChangeClass={setSelectedClassId}
              onSavePtsMeta={(studentId, meta, options) =>
                runMutation(
                  () => savePtsMetaBatchDoc([{ studentId, ...meta }], db),
                  options?.silent
                    ? undefined
                    : 'Absensi dan catatan wali kelas berhasil disimpan.',
                )
              }
              onUpdateConfig={(cfg: SchoolConfig, options) =>
                runMutation(
                  () => updateSchoolConfigDoc(cfg, db),
                  options?.silent
                    ? undefined
                    : 'Pengaturan kota & tanggal rapor berhasil disimpan.',
                )
              }
              onOpenAbsensiWali={() => setActiveTab('absensi_wali')}
            />
          )}

          {activeTab === 'master_data' && effectiveRole === 'kurikulum' && (
            <MasterDataView
              db={db}
              currentUser={currentUser}
              onUpdateConfig={(cfg: SchoolConfig, options) =>
                runMutation(
                  () => updateSchoolConfigDoc(cfg, db),
                  options?.silent
                    ? undefined
                    : 'Profil sekolah & data pimpinan berhasil diperbarui.',
                )
              }
              onAddClass={(cls: Omit<Classroom, 'id'>) =>
                runMutation(
                  () => addClassDoc(cls, db),
                  'Kelas baru ditambahkan.',
                )
              }
              onUpdateClass={(id, cls) =>
                runMutation(
                  () => updateClassDoc(id, cls, db),
                  'Data kelas diperbarui.',
                )
              }
              onDeleteClass={(id) =>
                runMutation(
                  () => deleteClassDoc(id, db),
                  'Kelas dihapus.',
                )
              }
              onAddStudent={(stu: Omit<Student, 'id'>) =>
                runMutation(
                  () => addStudentDoc(stu, db),
                  'Siswa baru ditambahkan.',
                )
              }
              onBulkAddStudents={async (payload) => {
                try {
                  const summary = await bulkAddStudentsDoc(payload, db);
                  const parts = [`${summary.createdCount} siswa diimpor`];
                  if (summary.createdClassesCount > 0) {
                    parts.push(`${summary.createdClassesCount} kelas baru dibuat`);
                  }
                  if (summary.skippedCount > 0) {
                    parts.push(`${summary.skippedCount} duplikat dilewati`);
                  }
                  pushToast('success', parts.join(' · ') + '.');
                } catch (err) {
                  pushToast(
                    'error',
                    err instanceof Error ? err.message : 'Gagal mengimpor data siswa.',
                  );
                  throw err;
                }
              }}
              onUpdateStudent={(id, stu) =>
                runMutation(
                  () => updateStudentDoc(id, stu, db),
                  'Data siswa diperbarui.',
                )
              }
              onDeleteStudent={(id) =>
                runMutation(
                  () => deleteStudentDoc(id, db),
                  'Data siswa dihapus.',
                )
              }
              onReorderClassStudents={(classId, orderedStudentIds) =>
                runMutation(
                  () => reorderClassStudentsDoc(classId, orderedStudentIds, db),
                  'Urutan absen siswa berhasil diperbarui.',
                )
              }
              onSortClassStudentsAZ={(classId) =>
                runMutation(
                  () => resetClassAbsenAlphabeticalDoc(classId, db),
                  'Daftar absen siswa diurutkan sesuai abjad nama (A–Z).',
                )
              }
              onAddSubject={(sub: Omit<Subject, 'id' | 'submittedClassIds'>) =>
                runMutation(
                  () => addSubjectDoc(sub, db),
                  'Mata pelajaran & kolom penilaian standar berhasil ditambahkan.',
                )
              }
              onUpdateSubject={(id, sub) =>
                runMutation(
                  () => updateSubjectDoc(id, sub, db),
                  'Mata pelajaran diperbarui.',
                )
              }
              onDeleteSubject={(id) =>
                runMutation(
                  () => deleteSubjectDoc(id, db),
                  'Mata pelajaran dihapus.',
                )
              }
              onReorderSubjects={(orderedIds, toastMsg) =>
                runMutation(
                  () => reorderSubjectsDoc(orderedIds, db),
                  toastMsg ?? 'Urutan mata pelajaran diperbarui.',
                )
              }
              onSyncMissingAssessments={() =>
                runMutation(
                  () => applyAssessmentTemplateDoc({ applyAllEmpty: true }, db),
                  'Komponen penilaian standar berhasil dilengkapi untuk seluruh kelas & mapel.',
                )
              }
              onRestoreDatabase={(restoredState) =>
                runMutation(
                  () => seedFullDatabaseToFirestore(restoredState, db),
                  'Seluruh data sekolah berhasil dipulihkan ke database cloud.',
                )
              }
              onCreateUser={(payload) =>
                runMutation(
                  () => createStaffInviteDoc(payload, db.users ?? [], db),
                  `Data guru & akses ${payload.email} berhasil ditambahkan.`,
                )
              }
              onUpdateUser={(id, payload) =>
                runMutation(
                  () => updateStaffInviteDoc(id, payload, db.users ?? [], db),
                  'Data guru & akun pengguna berhasil diperbarui.',
                )
              }
              onDeleteUser={(id) =>
                runMutation(
                  () => deleteStaffInviteDoc(id),
                  'Akses pengguna dihapus.',
                )
              }
              onSyncTeachers={async () => {
                try {
                  const res = await syncAllTeachersToCatalogDoc(db);
                  const total =
                    res.updatedSubjects + res.updatedClasses + res.updatedUsers;
                  if (total > 0) {
                    pushToast(
                      'success',
                      `Sinkronisasi selesai (${res.updatedSubjects} mapel, ${res.updatedClasses} kelas, ${res.updatedUsers} akun guru diperbarui).`,
                    );
                  } else {
                    pushToast(
                      'info',
                      'Seluruh data nama guru dan NIP sudah seragam di semua lembar.',
                    );
                  }
                } catch (err) {
                  pushToast(
                    'error',
                    err instanceof Error
                      ? err.message
                      : 'Gagal menyinkronkan data guru & NIP.',
                  );
                  throw err;
                }
              }}
              onSaveActivityProgram={(payload) =>
                runMutation(
                  async () => {
                    await saveActivityProgramDoc(payload);
                  },
                  payload.id
                    ? `Kegiatan ${payload.nama} berhasil diperbarui.`
                    : `Kegiatan ${payload.nama} berhasil ditambahkan.`,
                )
              }
              onDeleteActivityProgram={(programId) =>
                runMutation(
                  () => deleteActivityProgramDoc(programId),
                  'Kegiatan berhasil dihapus dari Master Data.',
                )
              }
              onNotify={pushToast}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi cepat HP"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-safe shadow-[0_-4px_16px_rgba(15,23,42,0.05)] no-print"
      >
        <div className="grid grid-cols-5 h-14">
          {(effectiveRole === 'kepala_sekolah'
            ? ([
                {
                  id: 'supervisi_kepsek',
                  label: 'Supervisi',
                  icon: ClipboardCheck,
                  activeClass: 'text-emerald-700 font-semibold',
                  activeIconBg: 'bg-emerald-100 text-emerald-700',
                },
                {
                  id: 'dashboard',
                  label: 'Beranda',
                  icon: LayoutDashboard,
                  activeClass: 'text-teal-700 font-semibold',
                  activeIconBg: 'bg-teal-100 text-teal-700',
                },
                {
                  id: 'jurnal_guru',
                  label: 'Jurnal',
                  icon: NotebookPen,
                  activeClass: 'text-cyan-700 font-semibold',
                  activeIconBg: 'bg-cyan-100 text-cyan-700',
                },
                {
                  id: 'rekap_leger',
                  label: 'Leger',
                  icon: FileSpreadsheet,
                  activeClass: 'text-indigo-700 font-semibold',
                  activeIconBg: 'bg-indigo-100 text-indigo-700',
                },
              ] as Array<{
                id: ActiveTab;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
                activeClass: string;
                activeIconBg: string;
              }>)
            : ([
                {
                  id: 'dashboard',
                  label: 'Beranda',
                  icon: LayoutDashboard,
                  activeClass: 'text-teal-700 font-semibold',
                  activeIconBg: 'bg-teal-100 text-teal-700',
                },
                {
                  id: 'input_nilai',
                  label: 'Nilai',
                  icon: BookOpenCheck,
                  activeClass: 'text-sky-700 font-semibold',
                  activeIconBg: 'bg-sky-100 text-sky-700',
                },
                {
                  id: 'jurnal_guru',
                  label: 'Jurnal',
                  icon: NotebookPen,
                  activeClass: 'text-cyan-700 font-semibold',
                  activeIconBg: 'bg-cyan-100 text-cyan-700',
                },
                {
                  id: 'absensi_wali',
                  label: 'Absensi',
                  icon: CalendarCheck2,
                  activeClass: 'text-amber-700 font-semibold',
                  activeIconBg: 'bg-amber-100 text-amber-700',
                },
              ] as Array<{
                id: ActiveTab;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
                activeClass: string;
                activeIconBg: string;
              }>)
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition-colors ${
                  active
                    ? item.activeClass
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span
                  className={`px-2.5 py-0.5 rounded-lg transition-colors ${
                    active ? item.activeIconBg : ''
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                </span>
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition-colors ${
              activeTab === 'supervisi_kepsek' ||
              activeTab === 'sk_dokumen' ||
              activeTab === 'modul_ajar' ||
              activeTab === 'bank_soal' ||
              activeTab === 'jadwal_pelajaran' ||
              activeTab === 'prota_promes' ||
              activeTab === 'cp_atp_kktp' ||
              activeTab === 'rekap_leger' ||
              activeTab === 'rapor_pts' ||
              activeTab === 'master_data'
                ? 'text-indigo-700 font-semibold'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <span
              className={`px-2.5 py-0.5 rounded-lg transition-colors ${
                activeTab === 'supervisi_kepsek' ||
                activeTab === 'sk_dokumen' ||
                activeTab === 'modul_ajar' ||
                activeTab === 'bank_soal' ||
                activeTab === 'jadwal_pelajaran' ||
                activeTab === 'prota_promes' ||
                activeTab === 'cp_atp_kktp' ||
                activeTab === 'rekap_leger' ||
                activeTab === 'rapor_pts' ||
                activeTab === 'master_data'
                  ? 'bg-indigo-100 text-indigo-700'
                  : ''
              }`}
            >
              <Menu className="w-4 h-4 shrink-0" />
            </span>
            <span className="text-[11px] leading-none whitespace-nowrap">
              Menu
            </span>
          </button>
        </div>
      </nav>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
