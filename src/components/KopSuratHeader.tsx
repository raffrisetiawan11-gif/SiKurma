import React from 'react';
import type { SchoolConfig } from '../types/curriculum.ts';
import { buildKopContactLine, isValidLogoDataUrl } from '../utils/kopSuratHelper.ts';

interface KopSuratHeaderProps {
  config: SchoolConfig;
  extraLine?: string;
  compact?: boolean;
  className?: string;
}

export const KopSuratHeader: React.FC<KopSuratHeaderProps> = ({
  config,
  extraLine,
  compact = false,
  className = '',
}) => {
  const leftLogo = isValidLogoDataUrl(config.logoDinasDataUrl) ? config.logoDinasDataUrl : '';
  const rightLogo = isValidLogoDataUrl(config.logoSekolahDataUrl) ? config.logoSekolahDataUrl : '';
  const hasAnyLogo = Boolean(leftLogo || rightLogo);

  const inst1 = config.kopInstansi1?.trim() || '';
  const inst2 = config.kopInstansi2?.trim() || '';
  const alamat = config.kopAlamat?.trim() || '';
  const contactLine = buildKopContactLine(config, extraLine);

  return (
    <header
      className={`border-b-4 border-double border-slate-900 ${
        compact ? 'pb-2.5 mb-3' : 'pb-3 mb-4'
      } text-slate-900 ${className}`}
    >
      <div className="flex items-center justify-between gap-3 sm:gap-4">
        {hasAnyLogo && (
          <div
            className={`${
              compact ? 'w-12 h-12 sm:w-14 sm:h-14' : 'w-14 h-14 sm:w-18 sm:h-18'
            } shrink-0 flex items-center justify-center`}
          >
            {leftLogo && (
              <img
                src={leftLogo}
                alt="Logo Dinas"
                className="max-w-full max-h-full object-contain"
              />
            )}
          </div>
        )}

        <div className="flex-1 min-w-0 text-center leading-snug">
          {inst1 && (
            <p
              className={`${
                compact ? 'text-[10px] sm:text-xs' : 'text-xs sm:text-sm'
              } font-bold uppercase tracking-wide text-slate-800`}
            >
              {inst1}
            </p>
          )}
          {inst2 && (
            <p
              className={`${
                compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
              } font-bold uppercase tracking-wide text-slate-900`}
            >
              {inst2}
            </p>
          )}
          <h2
            className={`${
              compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
            } font-bold uppercase tracking-tight text-slate-950`}
          >
            {config.namaSekolah || 'Satuan Pendidikan'}
          </h2>
          {alamat && (
            <p className="text-[10px] sm:text-xs text-slate-700 mt-0.5">{alamat}</p>
          )}
          {contactLine && (
            <p className="text-[10px] sm:text-[11px] text-slate-600">{contactLine}</p>
          )}
        </div>

        {hasAnyLogo && (
          <div
            className={`${
              compact ? 'w-12 h-12 sm:w-14 sm:h-14' : 'w-14 h-14 sm:w-18 sm:h-18'
            } shrink-0 flex items-center justify-center`}
          >
            {rightLogo && (
              <img
                src={rightLogo}
                alt="Logo Sekolah"
                className="max-w-full max-h-full object-contain"
              />
            )}
          </div>
        )}
      </div>
    </header>
  );
};
