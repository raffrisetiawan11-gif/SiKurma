import type {
  AssessmentColumn,
  Classroom,
  DatabaseState,
  GradeRecord,
  KatrolLog,
  PtsStudentMeta,
  SchoolConfig,
  Student,
  Subject,
  SubjectCurriculum,
} from '../types/curriculum.ts';
import {
  normalizeNoAbsen,
  sortStudentsByAbsen,
} from './studentOrder.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateAndNormalizeDatabase(raw: unknown): DatabaseState {
  if (!isRecord(raw)) {
    throw new Error('Format file backup tidak valid: objek JSON utama tidak ditemukan.');
  }

  if (!isRecord(raw.config)) {
    throw new Error('Format file backup tidak valid: bagian config sekolah tidak ditemukan.');
  }

  if (
    !Array.isArray(raw.classes) ||
    !Array.isArray(raw.students) ||
    !Array.isArray(raw.subjects) ||
    !Array.isArray(raw.assessments) ||
    !Array.isArray(raw.grades)
  ) {
    throw new Error(
      'Format file backup tidak valid: data kelas, siswa, mapel, penilaian, atau nilai tidak lengkap.',
    );
  }

  const rawCfg = raw.config;
  const config: SchoolConfig = {
    namaSekolah: String(rawCfg.namaSekolah ?? 'Sekolah').trim().slice(0, 120) || 'Sekolah',
    npsn: String(rawCfg.npsn ?? '').trim().slice(0, 30),
    tahunAjaran: String(rawCfg.tahunAjaran ?? '2025/2026').trim().slice(0, 30),
    semester: rawCfg.semester === 'Genap' ? 'Genap' : 'Ganjil',
    faseDefault: String(rawCfg.faseDefault ?? 'Fase D').trim().slice(0, 30),
    kepalaSekolah: String(rawCfg.kepalaSekolah ?? '-').trim().slice(0, 120),
    nipKepalaSekolah: rawCfg.nipKepalaSekolah
      ? String(rawCfg.nipKepalaSekolah).trim().slice(0, 40)
      : '',
    wakaKurikulum: String(rawCfg.wakaKurikulum ?? '-').trim().slice(0, 120),
    nipWakaKurikulum: rawCfg.nipWakaKurikulum
      ? String(rawCfg.nipWakaKurikulum).trim().slice(0, 40)
      : '',
    kota: rawCfg.kota ? String(rawCfg.kota).trim().slice(0, 80) : undefined,
    tanggalRaporPts: rawCfg.tanggalRaporPts
      ? String(rawCfg.tanggalRaporPts).trim().slice(0, 40)
      : undefined,
  };

  const classes: Classroom[] = raw.classes.map((item, idx) => {
    if (!isRecord(item) || !item.id || !item.nama) {
      throw new Error(`Data kelas pada baris ${idx + 1} tidak valid.`);
    }
    return {
      id: String(item.id),
      nama: String(item.nama).trim().slice(0, 40),
      tingkat: String(item.tingkat ?? 'VII').trim().slice(0, 20),
      fase: String(item.fase ?? config.faseDefault).trim().slice(0, 30),
      waliKelas: String(item.waliKelas ?? '-').trim().slice(0, 100),
      nipWaliKelas: item.nipWaliKelas
        ? String(item.nipWaliKelas).trim().slice(0, 40)
        : '',
    };
  });

  const rawStudents: Student[] = raw.students.map((item, idx) => {
    if (!isRecord(item) || !item.id || !item.nama || !item.classId) {
      throw new Error(`Data siswa pada baris ${idx + 1} tidak valid.`);
    }
    const noAbsen = normalizeNoAbsen(item.noAbsen);
    return {
      id: String(item.id),
      ...(noAbsen !== undefined ? { noAbsen } : {}),
      nis: String(item.nis ?? '').trim().slice(0, 30),
      nisn: String(item.nisn ?? '').trim().slice(0, 30),
      nama: String(item.nama).trim().slice(0, 120),
      jenisKelamin: item.jenisKelamin === 'P' ? 'P' : 'L',
      classId: String(item.classId),
    };
  });

  const students: Student[] = [];
  for (const cls of classes) {
    students.push(
      ...sortStudentsByAbsen(rawStudents.filter((s) => s.classId === cls.id)),
    );
  }
  const knownClassIds = new Set(classes.map((c) => c.id));
  const orphanStudents = rawStudents.filter((s) => !knownClassIds.has(s.classId));
  if (orphanStudents.length > 0) {
    students.push(...sortStudentsByAbsen(orphanStudents));
  }

  const subjects: Subject[] = raw.subjects.map((item, idx) => {
    if (!isRecord(item) || !item.id || !item.nama) {
      throw new Error(`Data mata pelajaran pada baris ${idx + 1} tidak valid.`);
    }
    return {
      id: String(item.id),
      kode: String(item.kode ?? String(item.nama).slice(0, 3).toUpperCase()).trim().slice(0, 12),
      nama: String(item.nama).trim().slice(0, 100),
      guruPengampu: String(item.guruPengampu ?? '-').trim().slice(0, 120),
      nipGuru: String(item.nipGuru ?? '').trim().slice(0, 40),
      kktp: Math.max(0, Math.min(100, Number(item.kktp ?? 75))),
      bobotFormatif: Math.max(0, Math.min(100, Number(item.bobotFormatif ?? 30))),
      bobotSumatifLM: Math.max(0, Math.min(100, Number(item.bobotSumatifLM ?? 40))),
      bobotSumatifTengah:
        item.bobotSumatifTengah !== undefined
          ? Math.max(0, Math.min(100, Number(item.bobotSumatifTengah)))
          : 0,
      bobotSumatifAkhir: Math.max(0, Math.min(100, Number(item.bobotSumatifAkhir ?? 30))),
      submittedClassIds: Array.isArray(item.submittedClassIds)
        ? item.submittedClassIds.map((cid) => String(cid))
        : [],
    };
  });

  const assessments: AssessmentColumn[] = raw.assessments.map((item, idx) => {
    if (!isRecord(item) || !item.id || !item.subjectId || !item.classId || !item.nama) {
      throw new Error(`Data komponen penilaian pada baris ${idx + 1} tidak valid.`);
    }
    const jenis =
      item.jenis === 'formatif' ||
      item.jenis === 'sumatif_lm' ||
      item.jenis === 'sumatif_tengah' ||
      item.jenis === 'sumatif_akhir'
        ? item.jenis
        : 'formatif';
    return {
      id: String(item.id),
      subjectId: String(item.subjectId),
      classId: String(item.classId),
      jenis,
      nama: String(item.nama).trim().slice(0, 80),
      deskripsiTp: String(item.deskripsiTp ?? '').trim().slice(0, 300),
      tanggal: String(item.tanggal ?? new Date().toISOString().slice(0, 10)),
    };
  });

  const grades: GradeRecord[] = raw.grades.map((item, idx) => {
    if (!isRecord(item) || !item.id || !item.classId || !item.subjectId || !item.studentId) {
      throw new Error(`Data nilai siswa pada baris ${idx + 1} tidak valid.`);
    }
    const sanitizedScores: Record<string, number | null> = {};
    if (isRecord(item.scores)) {
      for (const [k, v] of Object.entries(item.scores)) {
        if (v === null || v === undefined || v === '') {
          sanitizedScores[k] = null;
        } else {
          const num = Number(v);
          sanitizedScores[k] = Number.isNaN(num)
            ? null
            : Math.max(0, Math.min(100, Math.round(num * 10) / 10));
        }
      }
    }
    const rawKatrol = item.katrolScore;
    const katrolScore =
      rawKatrol === null || rawKatrol === undefined || rawKatrol === ''
        ? null
        : Number.isNaN(Number(rawKatrol))
          ? null
          : Math.max(0, Math.min(100, Math.round(Number(rawKatrol) * 10) / 10));

    return {
      id: String(item.id),
      classId: String(item.classId),
      subjectId: String(item.subjectId),
      studentId: String(item.studentId),
      scores: sanitizedScores,
      katrolScore,
      catatanGuru: String(item.catatanGuru ?? '').trim().slice(0, 500),
      updatedAt: String(item.updatedAt ?? new Date().toISOString()),
    };
  });

  const katrolLogs: KatrolLog[] = Array.isArray(raw.katrolLogs)
    ? raw.katrolLogs.filter(isRecord).slice(0, 50).map((item) => {
        const metode =
          item.metode === 'linear' || item.metode === 'offset' || item.metode === 'kktp_floor'
            ? item.metode
            : 'linear';
        const rawParams = isRecord(item.params) ? item.params : {};
        return {
          id: String(item.id ?? `ktrl-${Date.now().toString(36)}`),
          classId: String(item.classId ?? ''),
          subjectId: String(item.subjectId ?? ''),
          metode,
          params: {
            minTarget: Number(rawParams.minTarget ?? 75),
            maxTarget: Number(rawParams.maxTarget ?? 95),
            offsetPoints: Number(rawParams.offsetPoints ?? 0),
            maxCap: Number(rawParams.maxCap ?? 95),
          },
          affectedCount: Number(item.affectedCount ?? 0),
          avgBefore: Number(item.avgBefore ?? 0),
          avgAfter: Number(item.avgAfter ?? 0),
          appliedAt: String(item.appliedAt ?? new Date().toISOString()),
          appliedBy: String(item.appliedBy ?? config.wakaKurikulum),
        };
      })
    : [];

  const ptsMeta: Record<string, PtsStudentMeta> = {};
  if (isRecord(raw.ptsMeta)) {
    for (const [stuId, val] of Object.entries(raw.ptsMeta)) {
      if (isRecord(val)) {
        ptsMeta[stuId] = {
          sakit: Math.max(0, Math.min(365, Math.round(Number(val.sakit ?? 0)) || 0)),
          izin: Math.max(0, Math.min(365, Math.round(Number(val.izin ?? 0)) || 0)),
          alpha: Math.max(0, Math.min(365, Math.round(Number(val.alpha ?? 0)) || 0)),
          catatanWali: String(val.catatanWali ?? '').trim().slice(0, 600),
        };
      }
    }
  }

  const subjectCurriculums: Record<string, SubjectCurriculum> = {};
  if (isRecord(raw.subjectCurriculums)) {
    for (const [sid, val] of Object.entries(raw.subjectCurriculums)) {
      if (!isRecord(val)) continue;
      const rawTps = Array.isArray(val.tps) ? val.tps : [];
      const tps = rawTps
        .filter(isRecord)
        .slice(0, 150)
        .map((item, idx) => {
          const tRaw = String(item.tingkat ?? '7').trim();
          const tingkat: '7' | '8' | '9' = tRaw === '9' ? '9' : tRaw === '8' ? '8' : '7';
          const semester: 'Ganjil' | 'Genap' = item.semester === 'Genap' ? 'Genap' : 'Ganjil';
          const source: 'ai' | 'manual' | 'modul_ajar' =
            item.source === 'manual' || item.source === 'modul_ajar' ? item.source : 'ai';
          return {
            id: String(item.id ?? `tp-${idx + 1}`).slice(0, 80),
            tingkat,
            semester,
            kodeTp: String(item.kodeTp ?? `${tingkat}.${semester === 'Ganjil' ? 1 : 2}.${idx + 1}`).slice(0, 30),
            materi: String(item.materi ?? '').trim().slice(0, 220),
            tp: String(item.tp ?? '').trim().slice(0, 380),
            alokasiJp: String(item.alokasiJp ?? '4 JP').trim().slice(0, 40) || '4 JP',
            source,
          };
        })
        .filter((item) => item.materi && item.tp);

      subjectCurriculums[sid] = {
        subjectId: String(val.subjectId ?? sid),
        cpFaseD: String(val.cpFaseD ?? '').trim().slice(0, 4000),
        tps,
        updatedByNama: String(val.updatedByNama ?? 'Urusan Kurikulum').trim().slice(0, 120) || 'Urusan Kurikulum',
        updatedAt: String(val.updatedAt ?? new Date().toISOString()),
      };
    }
  }

  return {
    config,
    classes,
    students,
    subjects,
    assessments,
    grades,
    katrolLogs,
    ptsMeta,
    ...(Object.keys(subjectCurriculums).length > 0 ? { subjectCurriculums } : {}),
  };
}
