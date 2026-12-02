import React, { useState } from 'react';
import { BarChart3, Cloud, LogIn, ShieldCheck } from 'lucide-react';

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
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-6 pt-7 pb-5 border-b border-slate-100 bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-900">
                SiKurma
              </h1>
              <p className="text-xs text-slate-500">
                Penilaian Kurikulum Merdeka Sekolah
              </p>
            </div>
          </div>

          <div className="mt-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Masuk ke Akun Guru / Kurikulum
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Gunakan akun Google sekolah (Belajar.id) atau Gmail yang telah didaftarkan oleh Urusan Kurikulum. Seluruh master data, nilai, dan absensi tersinkronisasi otomatis di semua perangkat.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="px-3.5 py-2.5 text-xs text-teal-900 bg-teal-50/70 border border-teal-200 rounded-lg flex items-start gap-2.5 leading-relaxed">
            <Cloud className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <span>
              Terhubung ke Database Cloud Bersama. Perubahan dari laptop, HP guru, maupun browser lain langsung tersimpan otomatis.
            </span>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg leading-relaxed">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleClick}
            className="w-full min-h-[44px] py-3 px-4 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
          >
            {busy ? (
              <>
                <ShieldCheck className="w-4 h-4 animate-pulse" />
                <span>Menghubungkan Akun &amp; Data...</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" />
                <span>Masuk dengan Akun Google</span>
              </>
            )}
          </button>

          <p className="text-[11px] text-center text-slate-400 leading-relaxed">
            Pastikan Anda memilih email Belajar.id / Gmail yang terdaftar di menu Master Data → Akun Pengguna.
          </p>
        </div>
      </div>
    </div>
  );
}
