import { auth } from '../firebase.ts';
import type { BankTpActivityVariation, LearningModelType } from '../types/curriculum.ts';

async function postAiJson<T>(endpoint: string, payload: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sesi login Firebase tidak ditemukan. Silakan masuk ulang.');
  }
  const idToken = await user.getIdToken();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 95_000);

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Permintaan ke server AI melebihi batas waktu tunggu (95 detik). Silakan coba lagi.',
      );
    }
    throw new Error(
      err instanceof Error
        ? `Gagal terhubung ke server AI: ${err.message}`
        : 'Gagal terhubung ke server AI.',
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (res.status === 404) {
      throw new Error(
        `Endpoint AI (${endpoint}) tidak ditemukan (404). Muat ulang halaman atau pastikan server aplikasi berjalan.`,
      );
    }
    throw new Error(
      res.ok
        ? 'Respons AI tidak dapat dibaca.'
        : `Server AI mengembalikan error (${res.status}).`,
    );
  }

  if (!res.ok) {
    throw new Error(
      typeof parsed.error === 'string' && parsed.error
        ? parsed.error
        : `Permintaan AI gagal (${res.status}).`,
    );
  }

  return parsed as T;
}

export interface GeneratedTpOption {
  tp: string;
  materi: string;
  kegiatanVariasi: BankTpActivityVariation[];
}

export async function generateTpListAi(params: {
  tingkatKelas: '7' | '8' | '9';
  subjectName: string;
  semester: 'Ganjil' | 'Genap';
  tahunAjaran: string;
}): Promise<GeneratedTpOption[]> {
  const data = await postAiJson<{ items: GeneratedTpOption[] }>(
    '/api/ai/generate-tp',
    params,
  );
  return data.items ?? [];
}

export async function generateVariationKegiatanAi(params: {
  tingkatKelas: '7' | '8' | '9';
  subjectName: string;
  tp: string;
  materi: string;
  currentActivity?: string;
}): Promise<BankTpActivityVariation> {
  const data = await postAiJson<{ variation: BankTpActivityVariation }>(
    '/api/ai/variation-kegiatan',
    params,
  );
  return data.variation;
}

export interface GeneratedModulAjarResponse {
  tingkat: '7' | '8' | '9';
  fase: string;
  subjectName: string;
  semester: 'Ganjil' | 'Genap';
  tahunAjaran: string;
  alokasiJp: string;
  modelPembelajaran: LearningModelType;
  kompetensiAwal: string;
  profilPelajarPancasila: string[];
  saranaPrasarana: string;
  targetPesertaDidik: string;
  topikMateri: string;
  tujuanPembelajaran: string;
  pemahamanBermakna: string;
  pertanyaanPemantik: string[];
  kegiatanPendahuluan: string;
  kegiatanInti: string;
  kegiatanPenutup: string;
  asesmenDiagnostik: string;
  asesmenFormatif: string;
  asesmenSumatif: string;
  rubrikPenilaian: string;
  kktpDeskripsi: string;
  lkpdJudul: string;
  lkpdPetunjuk: string;
  lkpdTugas: string;
}

export async function generateModulAjarAi(params: {
  tingkatKelas: '7' | '8' | '9';
  subjectName: string;
  topik: string;
  tp?: string;
  alokasiJp: string;
  modelPembelajaran: LearningModelType;
  semester: 'Ganjil' | 'Genap';
  tahunAjaran: string;
  namaSekolah: string;
  kktp: number;
}): Promise<GeneratedModulAjarResponse> {
  const data = await postAiJson<{ modul: GeneratedModulAjarResponse }>(
    '/api/ai/generate-modul-ajar',
    params,
  );
  return data.modul;
}

export interface GeneratedCpTpMasterItem {
  tingkat: '7' | '8' | '9';
  semester: 'Ganjil' | 'Genap';
  kodeTp: string;
  materi: string;
  tp: string;
  alokasiJp: string;
}

export interface GeneratedCpTpMasterResponse {
  cpFaseD: string;
  tps: GeneratedCpTpMasterItem[];
}

export async function generateCpTpMasterAi(params: {
  subjectName: string;
  tingkatFilter?: 'ALL' | '7' | '8' | '9';
  semesterFilter?: 'ALL' | 'Ganjil' | 'Genap';
  tahunAjaran?: string;
  preferFast?: boolean;
}): Promise<GeneratedCpTpMasterResponse> {
  return postAiJson<GeneratedCpTpMasterResponse>('/api/ai/generate-cp-tp-master', params);
}

