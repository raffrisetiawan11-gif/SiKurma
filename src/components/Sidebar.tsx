import React from 'react';
import {
  BarChart3,
  BookMarked,
  BookOpenCheck,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  NotebookPen,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  RoleMode,
  SchoolConfig,
  UserAccount,
} from '../types/curriculum.ts';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  roleMode: RoleMode;
  onChangeRoleMode: (role: RoleMode) => void;
  config: SchoolConfig;
  currentUser: UserAccount | null;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  activeBg: string;
  activeText: string;
  iconBg: string;
  iconActiveBg: string;
  kurikulumOnly?: boolean;
  allowedRoles?: RoleMode[];
}> = [
  {
    id: 'supervisi_kepsek',
    label: 'Supervisi & Acc',
    icon: ClipboardCheck,
    activeBg: 'bg-emerald-50 border-emerald-200',
    activeText: 'text-emerald-900',
    iconBg: 'bg-emerald-50 text-emerald-700',
    iconActiveBg: 'bg-emerald-600 text-white',
    allowedRoles: ['kurikulum', 'kepala_sekolah'],
  },
  {
    id: 'dashboard',
    label: 'Beranda & Pantau',
    icon: LayoutDashboard,
    activeBg: 'bg-teal-50 border-teal-200',
    activeText: 'text-teal-900',
    iconBg: 'bg-teal-50 text-teal-600',
    iconActiveBg: 'bg-teal-600 text-white',
    allowedRoles: ['kurikulum', 'guru', 'kepala_sekolah'],
  },
  {
    id: 'input_nilai',
    label: 'Input Nilai Guru',
    icon: BookOpenCheck,
    activeBg: 'bg-sky-50 border-sky-200',
    activeText: 'text-sky-900',
    iconBg: 'bg-sky-50 text-sky-600',
    iconActiveBg: 'bg-sky-600 text-white',
    allowedRoles: ['kurikulum', 'guru'],
  },
  {
    id: 'jurnal_guru',
    label: 'Jurnal Mengajar',
    icon: NotebookPen,
    activeBg: 'bg-cyan-50 border-cyan-200',
    activeText: 'text-cyan-900',
    iconBg: 'bg-cyan-50 text-cyan-700',
    iconActiveBg: 'bg-cyan-600 text-white',
    allowedRoles: ['kurikulum', 'guru', 'kepala_sekolah'],
  },
  {
    id: 'modul_ajar',
    label: 'Modul Ajar (AI)',
    icon: BookMarked,
    activeBg: 'bg-indigo-50 border-indigo-200',
    activeText: 'text-indigo-900',
    iconBg: 'bg-indigo-50 text-indigo-600',
    iconActiveBg: 'bg-indigo-600 text-white',
    allowedRoles: ['kurikulum', 'guru'],
  },
  {
    id: 'bank_soal',
    label: 'Pembuatan Soal (AI)',
    icon: ClipboardList,
    activeBg: 'bg-teal-50 border-teal-200',
    activeText: 'text-teal-900',
    iconBg: 'bg-teal-50 text-teal-600',
    iconActiveBg: 'bg-teal-600 text-white',
    allowedRoles: ['kurikulum', 'guru'],
  },
  {
    id: 'jadwal_pelajaran',
    label: 'Jadwal Pelajaran',
    icon: CalendarDays,
    activeBg: 'bg-sky-50 border-sky-200',
    activeText: 'text-sky-900',
    iconBg: 'bg-sky-50 text-sky-600',
    iconActiveBg: 'bg-sky-600 text-white',
    allowedRoles: ['kurikulum', 'guru', 'kepala_sekolah'],
  },
  {
    id: 'prota_promes',
    label: 'Prota, Promes & ATP',
    icon: CalendarRange,
    activeBg: 'bg-emerald-50 border-emerald-200',
    activeText: 'text-emerald-900',
    iconBg: 'bg-emerald-50 text-emerald-600',
    iconActiveBg: 'bg-emerald-600 text-white',
    allowedRoles: ['kurikulum', 'guru'],
  },
  {
    id: 'rekap_leger',
    label: 'Rekap & Leger',
    icon: FileSpreadsheet,
    activeBg: 'bg-indigo-50 border-indigo-200',
    activeText: 'text-indigo-900',
    iconBg: 'bg-indigo-50 text-indigo-600',
    iconActiveBg: 'bg-indigo-600 text-white',
    allowedRoles: ['kurikulum', 'guru', 'kepala_sekolah'],
  },
  {
    id: 'absensi_wali',
    label: 'Absensi & Wali Kelas',
    icon: CalendarCheck2,
    activeBg: 'bg-amber-50 border-amber-200',
    activeText: 'text-amber-900',
    iconBg: 'bg-amber-50 text-amber-600',
    iconActiveBg: 'bg-amber-500 text-white',
    allowedRoles: ['kurikulum', 'guru'],
  },
  {
    id: 'rapor_pts',
    label: 'Rapor Tengah Sem.',
    icon: FileText,
    activeBg: 'bg-rose-50 border-rose-200',
    activeText: 'text-rose-900',
    iconBg: 'bg-rose-50 text-rose-600',
    iconActiveBg: 'bg-rose-600 text-white',
    allowedRoles: ['kurikulum', 'guru', 'kepala_sekolah'],
  },
  {
    id: 'katrol_nilai',
    label: 'Katrol Nilai',
    icon: SlidersHorizontal,
    activeBg: 'bg-violet-50 border-violet-200',
    activeText: 'text-violet-900',
    iconBg: 'bg-violet-50 text-violet-600',
    iconActiveBg: 'bg-violet-600 text-white',
    kurikulumOnly: true,
    allowedRoles: ['kurikulum'],
  },
  {
    id: 'master_data',
    label: 'Master Data',
    icon: Database,
    activeBg: 'bg-emerald-50 border-emerald-200',
    activeText: 'text-emerald-900',
    iconBg: 'bg-emerald-50 text-emerald-600',
    iconActiveBg: 'bg-emerald-600 text-white',
    kurikulumOnly: true,
    allowedRoles: ['kurikulum'],
  },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  roleMode,
  onChangeRoleMode,
  config,
  currentUser,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const isKurikulumUser = currentUser?.role === 'kurikulum';
  const effectiveRole: RoleMode = isKurikulumUser
    ? roleMode
    : (currentUser?.role ?? 'guru');

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.allowedRoles && !item.allowedRoles.includes(effectiveRole)) {
      return false;
    }
    if (item.kurikulumOnly && effectiveRole !== 'kurikulum') {
      return false;
    }
    return true;
  });

  const displayName =
    currentUser?.nama ||
    (effectiveRole === 'kurikulum'
      ? config.wakaKurikulum
      : effectiveRole === 'kepala_sekolah'
        ? config.kepalaSekolah || 'Kepala Sekolah'
        : 'Guru Mapel');
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'SK';

  const sidebarBody = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/90 w-64">
      <div className="px-5 py-5 bg-gradient-to-br from-teal-700 via-cyan-700 to-sky-700 text-white flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4 text-white" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              SiKurma
            </span>
          </div>
          <p className="text-xs font-medium text-teal-50 mt-2 leading-snug truncate">
            {config.namaSekolah}
          </p>
          <p className="text-[11px] text-cyan-100/90 mt-0.5 tabular-nums">
            TA {config.tahunAjaran} · Sem. {config.semester}
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 -mt-1 text-white/80 hover:text-white rounded-lg hover:bg-white/10"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {isKurikulumUser && (
        <div className="px-4 pt-4 pb-2">
          <p className="text-xs font-medium text-slate-500 mb-2 px-1">
            Mode Akses Kerja
          </p>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => onChangeRoleMode('kurikulum')}
              className={`min-h-[40px] lg:min-h-0 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                roleMode === 'kurikulum'
                  ? 'bg-gradient-to-r from-teal-600 to-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kurikulum
            </button>
            <button
              type="button"
              onClick={() => onChangeRoleMode('guru')}
              className={`min-h-[40px] lg:min-h-0 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                roleMode === 'guru'
                  ? 'bg-gradient-to-r from-teal-600 to-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Guru Mapel
            </button>
          </div>
        </div>
      )}

      <nav className="flex-1 px-3 py-3 space-y-1.5 overflow-y-auto" aria-label="Menu utama">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full min-h-[44px] flex items-center gap-3 px-2.5 py-2 text-sm font-medium rounded-xl border transition-all whitespace-nowrap shrink-0 ${
                isActive
                  ? `${item.activeBg} ${item.activeText} font-semibold shadow-2xs`
                  : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  isActive ? item.iconActiveBg : item.iconBg
                }`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-4 pb-safe border-t border-slate-200 bg-slate-50/70 text-xs text-slate-500 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-sky-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-slate-800 truncate">
              {displayName}
            </p>
            <p
              className="text-[11px] font-mono text-slate-400 truncate mt-0.5"
              title={currentUser?.email || ''}
            >
              {currentUser?.email || (currentUser ? `@${currentUser.username}` : '')}
            </p>
            <p className="text-[11px] font-medium text-teal-700 mt-0.5">
              {currentUser?.role === 'kurikulum'
                ? 'Urusan Kurikulum'
                : currentUser?.role === 'kepala_sekolah'
                  ? 'Kepala Sekolah'
                  : 'Guru Mapel'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[44px] lg:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 lg:py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{sidebarBody}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full max-w-[85vw]">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
