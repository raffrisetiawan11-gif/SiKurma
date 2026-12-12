import React from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase.ts';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isDatabaseError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
      isDatabaseError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error?.message || 'Terjadi kesalahan pada aplikasi.';
    let isQuotaError = false;
    let isDatabaseError = false;

    try {
      const parsed = JSON.parse(message) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed && typeof parsed.error === 'string') {
        isDatabaseError = true;
        if (parsed.error.toLowerCase().includes('quota exceeded')) {
          isQuotaError = true;
          message =
            'Kuota harian pembacaan/penulisan database cloud telah tercapai. Kuota akan direset otomatis pada hari berikutnya.';
        } else if (
          parsed.error.toLowerCase().includes('missing or insufficient permissions')
        ) {
          message = `Akses database ditolak untuk operasi ${parsed.operationType ?? 'read/write'} (${parsed.path ?? '-'}). Pastikan akun Google Anda terdaftar aktif di Urusan Kurikulum.`;
        } else {
          message = parsed.error;
        }
      }
    } catch {
      if (message.toLowerCase().includes('quota exceeded')) {
        isQuotaError = true;
        isDatabaseError = true;
        message =
          'Kuota harian pembacaan/penulisan database cloud telah tercapai. Kuota akan direset otomatis pada hari berikutnya.';
      }
    }

    return { hasError: true, message, isQuotaError, isDatabaseError };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('SiKurma ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="w-full max-w-md bg-white border border-red-200 rounded-xl p-6 space-y-4 shadow-xs">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {this.state.isQuotaError
                ? 'Kuota Database Harian Tercapai'
                : this.state.isDatabaseError
                  ? 'Terjadi Gangguan Koneksi Database'
                  : 'Terjadi Gangguan Tampilan Aplikasi'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {this.state.message}
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
              >
                Muat Ulang Aplikasi
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await signOut(auth);
                  } catch {
                    // Ignore signOut error
                  }
                  window.location.reload();
                }}
                className="w-full py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Keluar &amp; Ganti Akun Google
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
