import React from 'react';
import {
  BarChart3,
  BookOpenCheck,
  CalendarCheck2,
  Database,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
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
  kurikulumOnly?: boolean;
}> = [
  { id: 'dashboard', label: 'Beranda & Pantau', icon: LayoutDashboard },
  { id: 'input_nilai', label: 'Input Nilai Guru', icon: BookOpenCheck },
  { id: 'rekap_leger', label: 'Rekap & Leger', icon: FileSpreadsheet },
  { id: 'absensi_wali', label: 'Absensi & Wali Kelas', icon: CalendarCheck2 },
  { id: 'rapor_pts', label: 'Rapor Tengah Sem.', icon: FileText },
  {
    id: 'katrol_nilai',
    label: 'Katrol Nilai',
    icon: SlidersHorizontal,
    kurikulumOnly: true,
  },
  { id: 'master_data', label: 'Master Data', icon: Database, kurikulumOnly: true },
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
  const effectiveRole: RoleMode = isKurikulumUser ? roleMode : 'guru';

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.kurikulumOnly || effectiveRole === 'kurikulum',
  );

  const sidebarBody = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="px-5 py-5 border-b border-slate-200 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-teal-700 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              SiKurma
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 leading-snug">
            {config.namaSekolah}
          </p>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            TA {config.tahunAjaran} · {config.semester}
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-slate-500 hover:text-slate-700 rounded-lg"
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
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onChangeRoleMode('kurikulum')}
              className={`min-h-[40px] lg:min-h-0 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                roleMode === 'kurikulum'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kurikulum
            </button>
            <button
              type="button"
              onClick={() => onChangeRoleMode('guru')}
              className={`min-h-[40px] lg:min-h-0 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                roleMode === 'guru'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Guru Mapel
            </button>
          </div>
        </div>
      )}

      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto" aria-label="Menu utama">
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
              className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-teal-50 text-teal-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-teal-700' : 'text-slate-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-4 pb-safe border-t border-slate-200 text-xs text-slate-500 space-y-3">
        <div>
          <p className="font-semibold text-slate-800 truncate">
            {currentUser?.nama ||
              (effectiveRole === 'kurikulum'
                ? config.wakaKurikulum
                : 'Guru Mapel')}
          </p>
          <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5" title={currentUser?.email || ''}>
            {currentUser?.email || (currentUser ? `@${currentUser.username}` : '')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {currentUser?.role === 'kurikulum'
              ? 'Urusan Kurikulum'
              : 'Guru Mapel'}
          </p>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[44px] lg:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 lg:py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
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
