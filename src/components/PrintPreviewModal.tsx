import React, { useEffect, useState } from 'react';
import { FileDown, Printer, X, ZoomIn, ZoomOut } from 'lucide-react';

interface PrintPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  paperOrientation?: 'portrait' | 'landscape';
  onPrintNow: () => void;
  onDownloadPdf?: () => void;
  children: React.ReactNode;
}

export function PrintPreviewModal({
  open,
  onClose,
  title,
  subtitle,
  paperOrientation = 'landscape',
  onPrintNow,
  onDownloadPdf,
  children,
}: PrintPreviewModalProps) {
  const [zoom, setZoom] = useState<number>(100);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const paperWidthClass =
    paperOrientation === 'portrait' ? 'max-w-[820px]' : 'max-w-[1120px]';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/70 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Preview Top Toolbar */}
      <div className="bg-white border-b border-slate-200 px-3.5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-xs">
        <div className="min-w-0">
          <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          {/* Zoom controls on tablet/desktop */}
          <div className="hidden md:inline-flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1 mr-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(70, z - 10))}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors"
              title="Perkecil pratinjau"
              aria-label="Perkecil pratinjau"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-mono font-medium text-slate-700 tabular-nums min-w-[46px] text-center">
              {zoom}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(125, z + 10))}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors"
              title="Perbesar pratinjau"
              aria-label="Perbesar pratinjau"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          {onDownloadPdf && (
            <button
              type="button"
              onClick={onDownloadPdf}
              className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 transition-colors whitespace-nowrap"
            >
              <FileDown className="w-4 h-4 shrink-0" />
              <span>Unduh PDF</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPrintNow}
            className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-700 hover:to-cyan-700 rounded-xl shadow-xs transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Cetak Sekarang</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[42px] min-h-[42px] sm:min-w-0 sm:min-h-0 sm:p-2 inline-flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl border border-slate-200 sm:border-transparent transition-colors"
            aria-label="Tutup pratinjau cetak"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Paper Sheet Canvas */}
      <div className="flex-1 overflow-auto p-3 sm:p-6 md:p-8 bg-slate-200/80">
        <div
          className={`mx-auto ${paperWidthClass} bg-white text-black rounded-lg shadow-xl border border-slate-300 p-4 sm:p-8 transition-transform origin-top`}
          style={{ zoom: `${zoom}%` }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
