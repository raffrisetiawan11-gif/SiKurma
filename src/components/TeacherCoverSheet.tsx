import type { DatabaseState, TeacherCoverConfig } from '../types/curriculum.ts';
import { COVER_ACCENT_PALETTES, resolveCoverImageSrc } from '../utils/cpAtpKktpData.ts';
import { isValidLogoDataUrl } from '../utils/kopSuratHelper.ts';

interface TeacherCoverSheetProps {
  cover: TeacherCoverConfig;
  subjectNama: string;
  tingkat: string;
  guruNama: string;
  guruNip: string;
  config: DatabaseState['config'];
  compact?: boolean;
}

export function TeacherCoverSheet({
  cover,
  subjectNama,
  tingkat,
  guruNama,
  guruNip,
  config,
  compact = false,
}: TeacherCoverSheetProps) {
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
      {isModernSplit && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-4"
          style={{ backgroundColor: palette.primaryHex }}
        />
      )}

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
