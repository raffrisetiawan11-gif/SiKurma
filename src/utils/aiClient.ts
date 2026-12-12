import { auth } from '../firebase.ts';
import type { BankTpActivityVariation, LearningModelType } from '../types/curriculum.ts';
import type {
  GeneratedFullModulAjar,
  ModulGeneratorFormInput,
} from './modulCurriculumData.ts';

async function postAiJson<T>(
  endpoint: string,
  payload: Record<string, unknown>,
  timeoutMs = 75_000,
): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sesi login Firebase tidak ditemukan. Silakan masuk ulang.');
  }
  const idToken = await user.getIdToken();

  const attemptRequest = async (): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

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
          'Permintaan ke server AI melebihi batas waktu tunggu (75 detik). Silakan coba lagi.',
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
      const snippet = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
      const err = new Error(
        res.ok
          ? 'Respons AI tidak dapat dibaca.'
          : `Server AI mengembalikan error (${res.status})${snippet ? `: ${snippet}` : '.'}`,
      );
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }

    if (!res.ok) {
      const serverMsg =
        typeof parsed.error === 'string' && parsed.error
          ? parsed.error
          : typeof parsed.message === 'string' && parsed.message
            ? parsed.message
            : `Permintaan AI gagal (${res.status}).`;
      const err = new Error(serverMsg);
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }

    return parsed as T;
  };

  try {
    return await attemptRequest();
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 502 || status === 503 || status === 504) {
      await new Promise((resolve) => setTimeout(resolve, 900));
      return await attemptRequest();
    }
    throw err;
  }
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
  pembelajaranMendalam?: boolean;
  dimensiProfilLulusan?: string[];
  prinsipMendalam?: string[];
  kemitraanPembelajaran?: string;
  lingkunganPembelajaran?: string;
  pemanfaatanDigital?: string;
}): Promise<GeneratedModulAjarResponse> {
  const data = await postAiJson<{ modul?: GeneratedModulAjarResponse }>(
    '/api/ai/generate-modul-ajar',
    params,
  );
  if (!data?.modul || typeof data.modul !== 'object') {
    throw new Error('Data Modul Ajar dari server AI kosong. Silakan coba lagi.');
  }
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

export async function generateFullModulAjarAi(
  input: ModulGeneratorFormInput,
): Promise<GeneratedFullModulAjar> {
  const data = await postAiJson<{ modul?: GeneratedFullModulAjar }>(
    '/api/ai/generate-modul-ajar-lengkap',
    input as unknown as Record<string, unknown>,
    90_000,
  );
  if (!data?.modul || typeof data.modul !== 'object') {
    throw new Error('Data Modul Ajar lengkap dari server AI kosong. Silakan coba lagi.');
  }
  return data.modul;
}


