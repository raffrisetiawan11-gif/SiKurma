import React, { useCallback, useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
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
} from './types/curriculum.ts';
import { AbsensiWaliView } from './components/AbsensiWaliView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { GradebookView } from './components/GradebookView.tsx';
import { KatrolView } from './components/KatrolView.tsx';
import { LegerView } from './components/LegerView.tsx';
import { MasterDataView } from './components/MasterDataView.tsx';
import { RaporPtsView } from './components/RaporPtsView.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { ToastContainer, type ToastMessage } from './components/UiPrimitives.tsx';
import { executeLocalRequest, loadLocalDatabase } from './utils/localStore.ts';

export default function App() {
  const [db, setDb] = useState<DatabaseState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [useLocalMode, setUseLocalMode] = useState(false);

  const [roleMode, setRoleMode] = useState<RoleMode>('kurikulum');
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectedClassId, setSelectedClassId] = useState<string>('cls-7a');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('sub-mat');

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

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
    setDb(data);
    setSelectedClassId((prev) =>
      data.classes.some((c) => c.id === prev)
        ? prev
        : data.classes[0]?.id ?? '',
    );
    setSelectedSubjectId((prev) =>
      data.subjects.some((s) => s.id === prev)
        ? prev
        : data.subjects[0]?.id ?? '',
    );
    setError(null);
  }, []);

  const fetchState = useCallback(async () => {
    if (useLocalMode) {
      applyLoadedState(loadLocalDatabase());
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1500);

    try {
      const res = await fetch('/api/state', { signal: controller.signal });
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('application/json')) {
        setUseLocalMode(true);
        applyLoadedState(loadLocalDatabase());
        return;
      }
      const data = (await res.json()) as DatabaseState;
      if (
        !data ||
        !Array.isArray(data.classes) ||
        !Array.isArray(data.students) ||
        !Array.isArray(data.subjects)
      ) {
        setUseLocalMode(true);
        applyLoadedState(loadLocalDatabase());
        return;
      }
      applyLoadedState(data);
    } catch {
      setUseLocalMode(true);
      applyLoadedState(loadLocalDatabase());
    } finally {
      window.clearTimeout(timer);
      setLoading(false);
    }
  }, [useLocalMode, applyLoadedState]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const apiCall = async (
    url: string,
    method: string,
    body?: unknown,
    successMsg?: string,
  ) => {
    try {
      if (useLocalMode) {
        executeLocalRequest(url, method, body);
        applyLoadedState(loadLocalDatabase());
        if (successMsg) pushToast('success', successMsg);
        return;
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json') && (res.status === 404 || res.ok)) {
        setUseLocalMode(true);
        executeLocalRequest(url, method, body);
        applyLoadedState(loadLocalDatabase());
        if (successMsg) pushToast('success', successMsg);
        return;
      }
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errData.error ?? 'Operasi gagal diproses.');
      }
      await fetchState();
      if (successMsg) pushToast('success', successMsg);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.',
      );
      throw err;
    }
  };

  const handleChangeRoleMode = (nextRole: RoleMode) => {
    setRoleMode(nextRole);
    if (nextRole === 'guru' && activeTab === 'master_data') {
      setActiveTab('input_nilai');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="h-5 w-40 bg-slate-200 rounded animate-pulse" />
          <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-4 w-2/3 bg-slate-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !db) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Gagal Memuat Aplikasi
          </h2>
          <p className="text-sm text-slate-600">{error}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchState();
            }}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  const tabLabels: Record<ActiveTab, string> = {
    dashboard: 'Beranda & Pemantauan',
    input_nilai: 'Input Nilai Guru Mapel',
    rekap_leger: 'Rekap & Leger Nilai',
    absensi_wali: 'Absensi & Catatan Wali Kelas',
    rapor_pts: 'Rapor Tengah Semester (PTS / STS)',
    katrol_nilai: 'Katrol Nilai Siswa',
    master_data: 'Master Data',
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        roleMode={roleMode}
        onChangeRoleMode={handleChangeRoleMode}
        config={db.config}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500 truncate">
              <span className="font-medium text-slate-700 whitespace-nowrap">
                {roleMode === 'kurikulum' ? 'Urusan Kurikulum' : 'Guru Mapel'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-slate-900 font-medium truncate">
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

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              db={db}
              roleMode={roleMode}
              onNavigateTab={setActiveTab}
              onNavigateToGradebook={(classId, subjectId) => {
                setSelectedClassId(classId);
                setSelectedSubjectId(subjectId);
                setActiveTab('input_nilai');
              }}
            />
          )}

          {activeTab === 'input_nilai' && (
            <GradebookView
              db={db}
              selectedClassId={selectedClassId}
              selectedSubjectId={selectedSubjectId}
              onChangeClass={setSelectedClassId}
              onChangeSubject={setSelectedSubjectId}
              onSaveGrades={(classId, subjectId, records) =>
                apiCall(
                  '/api/grades/batch',
                  'PUT',
                  { classId, subjectId, records },
                  'Nilai siswa berhasil disimpan.',
                )
              }
              onAddAssessment={(
                payload: Omit<AssessmentColumn, 'id'> & {
                  applyToAllClasses?: boolean;
                },
              ) =>
                apiCall(
                  '/api/assessments',
                  'POST',
                  payload,
                  payload.applyToAllClasses
                    ? 'Komponen penilaian ditambahkan ke seluruh kelas.'
                    : 'Komponen penilaian ditambahkan.',
                )
              }
              onApplyDefaultAssessments={(payload) =>
                apiCall(
                  '/api/assessments/apply-template',
                  'POST',
                  payload,
                  'Komponen penilaian standar (TP 1–2, LM 1–2, SAS) berhasil dibuat.',
                )
              }
              onUpdateAssessment={(id, payload) =>
                apiCall(
                  `/api/assessments/${id}`,
                  'PUT',
                  payload,
                  'Komponen penilaian diperbarui.',
                )
              }
              onDeleteAssessment={(id) =>
                apiCall(
                  `/api/assessments/${id}`,
                  'DELETE',
                  undefined,
                  'Komponen penilaian dihapus.',
                )
              }
              onToggleSubmit={(subjectId, classId, submitted) =>
                apiCall(
                  `/api/subjects/${subjectId}/submit`,
                  'POST',
                  { classId, submitted },
                  submitted
                    ? 'Nilai kelas telah disetor ke Urusan Kurikulum.'
                    : 'Status setoran dibuka kembali ke draf.',
                )
              }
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
              selectedClassId={selectedClassId}
              onChangeClass={setSelectedClassId}
              onBatchSavePtsMeta={(records) =>
                apiCall(
                  '/api/pts-meta/batch',
                  'PUT',
                  { records },
                  'Seluruh data absensi & catatan wali kelas berhasil disimpan.',
                )
              }
              onOpenRaporPts={() => setActiveTab('rapor_pts')}
            />
          )}

          {activeTab === 'rapor_pts' && (
            <RaporPtsView
              db={db}
              selectedClassId={selectedClassId}
              onChangeClass={setSelectedClassId}
              onSavePtsMeta={(studentId, meta) =>
                apiCall(
                  `/api/pts-meta/${studentId}`,
                  'PUT',
                  meta,
                  'Absensi dan catatan wali kelas berhasil disimpan.',
                )
              }
              onUpdateConfig={(cfg: SchoolConfig) =>
                apiCall(
                  '/api/config',
                  'PUT',
                  cfg,
                  'Pengaturan kota & tanggal rapor berhasil disimpan.',
                )
              }
              onOpenAbsensiWali={() => setActiveTab('absensi_wali')}
            />
          )}

          {activeTab === 'katrol_nilai' && (
            <KatrolView
              db={db}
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
                apiCall(
                  '/api/katrol/apply',
                  'POST',
                  {
                    ...payload,
                    appliedBy:
                      roleMode === 'kurikulum'
                        ? db.config.wakaKurikulum
                        : 'Guru Mapel',
                  },
                  'Katrol nilai berhasil diterapkan ke Leger.',
                )
              }
              onResetKatrol={(classId, subjectId) =>
                apiCall(
                  '/api/katrol/reset',
                  'POST',
                  { classId, subjectId },
                  'Nilai dikembalikan ke nilai murni asli.',
                )
              }
            />
          )}

          {activeTab === 'master_data' && (
            <MasterDataView
              db={db}
              onUpdateConfig={(cfg: SchoolConfig) =>
                apiCall(
                  '/api/config',
                  'PUT',
                  cfg,
                  'Profil sekolah berhasil diperbarui.',
                )
              }
              onAddClass={(cls: Omit<Classroom, 'id'>) =>
                apiCall('/api/classes', 'POST', cls, 'Kelas baru ditambahkan.')
              }
              onUpdateClass={(id, cls) =>
                apiCall(
                  `/api/classes/${id}`,
                  'PUT',
                  cls,
                  'Data kelas diperbarui.',
                )
              }
              onDeleteClass={(id) =>
                apiCall(`/api/classes/${id}`, 'DELETE', undefined, 'Kelas dihapus.')
              }
              onAddStudent={(stu: Omit<Student, 'id'>) =>
                apiCall('/api/students', 'POST', stu, 'Siswa baru ditambahkan.')
              }
              onBulkAddStudents={async (payload) => {
                try {
                  let summary: {
                    createdCount: number;
                    skippedCount: number;
                    createdClassesCount: number;
                  };
                  if (useLocalMode) {
                    summary = executeLocalRequest(
                      '/api/students/bulk',
                      'POST',
                      payload,
                    ) as typeof summary;
                    applyLoadedState(loadLocalDatabase());
                  } else {
                    const res = await fetch('/api/students/bulk', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(payload),
                    });
                    const contentType = res.headers.get('content-type') ?? '';
                    if (!contentType.includes('application/json') && (res.status === 404 || res.ok)) {
                      setUseLocalMode(true);
                      summary = executeLocalRequest(
                        '/api/students/bulk',
                        'POST',
                        payload,
                      ) as typeof summary;
                      applyLoadedState(loadLocalDatabase());
                    } else if (!res.ok) {
                      const errData = (await res.json().catch(() => ({}))) as {
                        error?: string;
                      };
                      throw new Error(errData.error ?? 'Gagal mengimpor siswa.');
                    } else {
                      summary = (await res.json()) as typeof summary;
                      await fetchState();
                    }
                  }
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
                apiCall(
                  `/api/students/${id}`,
                  'PUT',
                  stu,
                  'Data siswa diperbarui.',
                )
              }
              onDeleteStudent={(id) =>
                apiCall(
                  `/api/students/${id}`,
                  'DELETE',
                  undefined,
                  'Data siswa dihapus.',
                )
              }
              onAddSubject={(sub: Omit<Subject, 'id' | 'submittedClassIds'>) =>
                apiCall(
                  '/api/subjects',
                  'POST',
                  sub,
                  'Mata pelajaran & kolom penilaian standar berhasil ditambahkan.',
                )
              }
              onUpdateSubject={(id, sub) =>
                apiCall(
                  `/api/subjects/${id}`,
                  'PUT',
                  sub,
                  'Mata pelajaran diperbarui.',
                )
              }
              onDeleteSubject={(id) =>
                apiCall(
                  `/api/subjects/${id}`,
                  'DELETE',
                  undefined,
                  'Mata pelajaran dihapus.',
                )
              }
              onReorderSubjects={(orderedIds, toastMsg) =>
                apiCall(
                  '/api/subjects/reorder',
                  'PUT',
                  { orderedIds },
                  toastMsg ?? 'Urutan mata pelajaran diperbarui.',
                )
              }
              onSyncMissingAssessments={() =>
                apiCall(
                  '/api/assessments/apply-template',
                  'POST',
                  { applyAllEmpty: true },
                  'Komponen penilaian standar berhasil dilengkapi untuk seluruh kelas & mapel.',
                )
              }
              onRestoreDatabase={(restoredState) =>
                apiCall(
                  '/api/restore',
                  'POST',
                  restoredState,
                  'Seluruh data sekolah berhasil dipulihkan dari file backup.',
                )
              }
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
