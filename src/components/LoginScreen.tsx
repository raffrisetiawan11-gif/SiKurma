import React, { useState } from 'react';
import {
  BookOpenCheck,
  Cloud,
  FileSpreadsheet,
  Loader2,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import {
  SIKURMA_BRAND_NAME,
  SIKURMA_MASCOT_SRC,
  SIKURMA_TAGLINE,
} from '../constants/branding.ts';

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
    <div className="min-h-screen relative overflow-hidden bg-[#EFF6F8] flex items-center justify-center p-4 sm:p-6">
      {/* Subtle logo-derived ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -left-24 w-[28rem] h-[28rem] rounded-full bg-[#39B5A8]/18 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -right-24 w-[32rem] h-[32rem] rounded-full bg-[#2A74B8]/16 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/3 right-1/4 w-56 h-56 rounded-full bg-[#F29F3D]/10 blur-3xl"
      />

      <div className="relative w-full max-w-4xl bg-white border border-slate-200/80 rounded-3xl shadow-[0_20px_50px_-18px_rgba(13,115,125,0.22)] overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Left Mascot Showcase Panel */}
        <div className="md:col-span-6 brand-hero-surface text-white p-7 sm:p-9 flex flex-col items-center justify-center text-center relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-[#39B5A8]/25 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-[#F29F3D]/20 blur-2xl"
          />

          <div className="relative bg-white rounded-3xl p-3 sm:p-4 shadow-[0_18px_38px_-12px_rgba(8,40,52,0.35)] ring-1 ring-white/80 max-w-[240px] sm:max-w-[268px] w-full">
            <img
              src={SIKURMA_MASCOT_SRC}
              alt="Logo dan maskot SiKurma Administrasi Digital"
              className="w-full aspect-square object-contain rounded-2xl"
            />
          </div>

          <p className="relative text-sm text-[#DDF3F2] mt-6 max-w-xs leading-relaxed">
            Satu ruang kerja terpadu untuk penilaian, jurnal mengajar, jadwal pelajaran, perangkat ajar, SK, dan rapor sekolah.
          </p>
        </div>

        {/* Right Sign-In Panel */}
        <div className="md:col-span-6 flex flex-col">
          <div aria-hidden="true" className="h-1.5 w-full brand-ribbon shrink-0" />

          <div className="flex-1 p-7 sm:p-10 flex flex-col justify-center space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#0D737D] tracking-wide">
                {SIKURMA_BRAND_NAME} · {SIKURMA_TAGLINE}
              </p>
              <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#142D45] leading-tight [text-wrap:balance]">
                Masuk ke Akun Sekolah Anda
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Gunakan akun Google sekolah (Belajar.id) atau Gmail yang telah didaftarkan oleh Urusan Kurikulum.
              </p>
            </div>

            <div className="space-y-3 py-1 border-y border-slate-100">
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-[#0D737D]/10 text-[#0D737D] flex items-center justify-center shrink-0 mt-0.5">
                  <Cloud className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-[#142D45]">Sinkron Cloud Real-Time</p>
                  <p className="text-xs text-slate-500">Data siswa, nilai, absensi, dan jadwal selalu terbaru di setiap perangkat.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-[#2A74B8]/10 text-[#2A74B8] flex items-center justify-center shrink-0 mt-0.5">
                  <BookOpenCheck className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-[#142D45]">Administrasi Guru Lengkap</p>
                  <p className="text-xs text-slate-500">Perangkat ajar terpadu, jurnal harian, bank soal, dan arsip SK resmi.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-[#F29F3D]/15 text-[#B4690E] flex items-center justify-center shrink-0 mt-0.5">
                  <FileSpreadsheet className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-[#142D45]">Siap Leger, Rapor & Supervisi</p>
                  <p className="text-xs text-slate-500">Rekap otomatis, ekspor PDF/Excel/DOCX, dan persetujuan Kepala Sekolah.</p>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="px-3.5 py-2.5 text-xs text-[#8E2A23] bg-[#FDF2F1] border border-[#F2C3BF] rounded-xl leading-relaxed">
                {errorMsg}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleClick}
                className="w-full min-h-[48px] py-3 px-4 text-sm font-semibold text-white brand-btn-primary rounded-xl shadow-[0_10px_22px_-8px_rgba(13,115,125,0.45)] hover:shadow-[0_14px_26px_-10px_rgba(13,115,125,0.55)] transition-all disabled:opacity-60 flex items-center justify-center gap-2.5 cursor-pointer"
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

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 text-center leading-snug">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0D737D] shrink-0" />
                <span>Akses hanya untuk email staf yang terdaftar di Master Data.</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
