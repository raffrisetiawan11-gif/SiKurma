import React, { useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Cloud,
  FileSpreadsheet,
  Loader2,
  LogIn,
} from 'lucide-react';

interface LoginScreenProps {
  authenticating?: boolean;
  errorMsg?: string | null;
  onGoogleSignIn: () => Promise<void>;
}

export function LoginScreen({
  authenticating = false,
  errorMsg = null,
  onGoogleSignIn,
}: LoginScreenProps) {
  const [submitting, setSubmitting] = useState(false);

  const handleClick = async () => {
    setSubmitting(true);
    try {
      await onGoogleSignIn();
    } finally {
      setSubmitting(false);
    }
  };

  const busy = authenticating || submitting;

  return (
    <div className="min-h-screen relative overflow-hidden bg-gradient-to-br from-teal-50 via-sky-50 to-amber-50 flex flex-col items-center justify-center p-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -left-24 w-80 h-80 rounded-full bg-teal-300/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -right-24 w-96 h-96 rounded-full bg-sky-300/25 blur-3xl"
      />

      <div className="relative w-full max-w-md bg-white/95 backdrop-blur-sm border border-slate-200/80 rounded-2xl shadow-lg overflow-hidden">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-teal-500 via-sky-500 to-amber-400"
        />

        <div className="px-6 pt-6 pb-5 border-b border-slate-100 bg-gradient-to-b from-white to-slate-50/40">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-600 to-sky-600 shadow-sm flex items-center justify-center text-white shrink-0">
              <BarChart3 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
                SiKurma
              </h1>
              <p className="text-xs font-medium text-teal-700">
                Penilaian Kurikulum Merdeka Sekolah
              </p>
            </div>
          </div>

          <div className="mt-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Masuk ke Akun Guru / Kurikulum
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Gunakan akun Google sekolah (Belajar.id) atau Gmail yang telah didaftarkan oleh Urusan Kurikulum. Seluruh master data, nilai, dan absensi tersinkronisasi otomatis.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-sky-50/80 border border-sky-100">
              <div className="w-7 h-7 mx-auto rounded-lg bg-sky-600 text-white flex items-center justify-center">
                <Cloud className="w-4 h-4" />
              </div>
              <p className="text-[11px] font-medium text-sky-900 mt-1.5 leading-tight">
                Sinkron Cloud
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-100">
              <div className="w-7 h-7 mx-auto rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                <BookOpenCheck className="w-4 h-4" />
              </div>
              <p className="text-[11px] font-medium text-emerald-900 mt-1.5 leading-tight">
                Simpan Otomatis
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-100">
              <div className="w-7 h-7 mx-auto rounded-lg bg-amber-500 text-white flex items-center justify-center">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <p className="text-[11px] font-medium text-amber-900 mt-1.5 leading-tight">
                Leger &amp; Rapor
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl leading-relaxed">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleClick}
            className="w-full min-h-[46px] py-3 px-4 text-sm font-semibold text-white bg-gradient-to-r from-teal-600 via-teal-600 to-sky-600 rounded-xl hover:from-teal-700 hover:to-sky-700 shadow-sm hover:shadow transition-all disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menghubungkan Akun &amp; Data...</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" />
                <span>Masuk dengan Akun Google</span>
              </>
            )}
          </button>

          <p className="text-[11px] text-center text-slate-500 leading-relaxed">
            Pastikan Anda memilih email Belajar.id / Gmail yang terdaftar di menu Master Data → Data Guru &amp; Akun.
          </p>
        </div>
      </div>
    </div>
  );
}
