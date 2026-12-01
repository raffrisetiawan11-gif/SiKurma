import type {
  AssessmentColumn,
  GradeRecord,
  KatrolMethod,
  KatrolParams,
  Student,
  Subject,
} from '../types/curriculum.ts';

export interface StudentSubjectSummary {
  studentId: string;
  avgFormatif: number | null;
  avgSumatifLM: number | null;
  avgSumatifAkhir: number | null;
  nilaiMurni: number | null;
  katrolScore: number | null;
  nilaiAkhir: number | null;
  tuntasKKTP: boolean | null;
  filledCount: number;
  totalAssessments: number;
  deskripsiCapaian: string;
}

function average(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const total = nums.reduce((acc, v) => acc + v, 0);
  return Math.round((total / nums.length) * 100) / 100;
}

export function roundScore(value: number): number {
  return Math.round(value);
}

export function clampScore(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

export function calculateStudentSubjectSummary(
  student: Student,
  subject: Subject,
  assessments: AssessmentColumn[],
  record?: GradeRecord,
): StudentSubjectSummary {
  const scores = record?.scores ?? {};

  const formatifCols = assessments.filter((a) => a.jenis === 'formatif');
  const sumatifLmCols = assessments.filter((a) => a.jenis === 'sumatif_lm');
  const sumatifAkhirCols = assessments.filter((a) => a.jenis === 'sumatif_akhir');

  const formatifVals: number[] = [];
  const sumatifLmVals: number[] = [];
  const sumatifAkhirVals: number[] = [];

  const scoredAssessments: { col: AssessmentColumn; val: number }[] = [];

  for (const col of formatifCols) {
    const val = scores[col.id];
    if (typeof val === 'number' && !Number.isNaN(val)) {
      formatifVals.push(val);
      scoredAssessments.push({ col, val });
    }
  }
  for (const col of sumatifLmCols) {
    const val = scores[col.id];
    if (typeof val === 'number' && !Number.isNaN(val)) {
      sumatifLmVals.push(val);
      scoredAssessments.push({ col, val });
    }
  }
  for (const col of sumatifAkhirCols) {
    const val = scores[col.id];
    if (typeof val === 'number' && !Number.isNaN(val)) {
      sumatifAkhirVals.push(val);
      scoredAssessments.push({ col, val });
    }
  }

  const avgFormatif = average(formatifVals);
  const avgSumatifLM = average(sumatifLmVals);
  const avgSumatifAkhir = average(sumatifAkhirVals);

  let weightedSum = 0;
  let activeWeight = 0;

  if (avgFormatif !== null && subject.bobotFormatif > 0) {
    weightedSum += avgFormatif * subject.bobotFormatif;
    activeWeight += subject.bobotFormatif;
  }
  if (avgSumatifLM !== null && subject.bobotSumatifLM > 0) {
    weightedSum += avgSumatifLM * subject.bobotSumatifLM;
    activeWeight += subject.bobotSumatifLM;
  }
  if (avgSumatifAkhir !== null && subject.bobotSumatifAkhir > 0) {
    weightedSum += avgSumatifAkhir * subject.bobotSumatifAkhir;
    activeWeight += subject.bobotSumatifAkhir;
  }

  const nilaiMurni =
    activeWeight > 0 ? Math.round((weightedSum / activeWeight) * 10) / 10 : null;

  const katrolScore =
    typeof record?.katrolScore === 'number' ? record.katrolScore : null;

  const nilaiAkhir = katrolScore !== null ? katrolScore : nilaiMurni;
  const tuntasKKTP =
    nilaiAkhir !== null ? Math.round(nilaiAkhir) >= subject.kktp : null;

  let deskripsiCapaian = '';
  if (scoredAssessments.length > 0) {
    const sorted = [...scoredAssessments].sort((a, b) => b.val - a.val);
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    const firstName = student.nama.split(' ')[0];
    const highTopic = highest.col.deskripsiTp || highest.col.nama;
    const lowTopic = lowest.col.deskripsiTp || lowest.col.nama;

    if (highest.val >= subject.kktp && lowest.val >= subject.kktp) {
      if (sorted.length > 1 && highest.col.id !== lowest.col.id) {
        deskripsiCapaian = `Menunjukkan penguasaan sangat baik pada ${highTopic}, dan baik pada ${lowTopic}.`;
      } else {
        deskripsiCapaian = `Menunjukkan penguasaan yang baik pada ${highTopic}.`;
      }
    } else if (highest.val >= subject.kktp && lowest.val < subject.kktp) {
      deskripsiCapaian = `Menunjukkan penguasaan baik pada ${highTopic}, namun ${firstName} masih perlu bimbingan pada ${lowTopic}.`;
    } else {
      deskripsiCapaian = `Perlu bimbingan dan pendampingan lebih lanjut terutama pada ${lowTopic}.`;
    }
  }

  return {
    studentId: student.id,
    avgFormatif,
    avgSumatifLM,
    avgSumatifAkhir,
    nilaiMurni,
    katrolScore,
    nilaiAkhir,
    tuntasKKTP,
    filledCount: scoredAssessments.length,
    totalAssessments: assessments.length,
    deskripsiCapaian,
  };
}

export interface KatrolPreviewRow {
  student: Student;
  nilaiMurni: number | null;
  nilaiKatrol: number | null;
  delta: number | null;
  tuntasSebelum: boolean | null;
  tuntasSesudah: boolean | null;
}

export function computeKatrolPreview(
  students: Student[],
  summaries: Map<string, StudentSubjectSummary>,
  kktp: number,
  metode: KatrolMethod,
  params: KatrolParams,
): KatrolPreviewRow[] {
  const validScores = students
    .map((s) => summaries.get(s.id)?.nilaiMurni ?? null)
    .filter((v): v is number => v !== null);

  const minAsli = validScores.length > 0 ? Math.min(...validScores) : 0;
  const maxAsli = validScores.length > 0 ? Math.max(...validScores) : 100;
  const rangeAsli = maxAsli - minAsli;

  return students.map((student) => {
    const summary = summaries.get(student.id);
    const murni = summary?.nilaiMurni ?? null;

    if (murni === null) {
      return {
        student,
        nilaiMurni: null,
        nilaiKatrol: null,
        delta: null,
        tuntasSebelum: null,
        tuntasSesudah: null,
      };
    }

    let hasil = murni;

    if (metode === 'linear') {
      const minBaru = clampScore(params.minTarget, 0, 100);
      const maxBaru = clampScore(Math.max(minBaru, params.maxTarget), 0, 100);
      if (rangeAsli <= 0.001) {
        hasil = Math.max(murni, minBaru);
      } else {
        hasil = minBaru + ((murni - minAsli) / rangeAsli) * (maxBaru - minBaru);
      }
    } else if (metode === 'offset') {
      const cap = clampScore(params.maxCap, 0, 100);
      hasil = Math.min(cap, murni + params.offsetPoints);
      if (murni > cap) {
        hasil = murni;
      }
    } else if (metode === 'kktp_floor') {
      const floorVal = clampScore(kktp, 0, 100);
      const cap = clampScore(params.maxCap, floorVal, 100);
      if (murni < floorVal) {
        // Lift proportionally between floorVal and floorVal + 3 so student rank order stays intact
        if (minAsli < floorVal && floorVal - minAsli > 0.001) {
          const ratio = (murni - minAsli) / (floorVal - minAsli);
          hasil = floorVal + ratio * Math.min(3, Math.max(0, cap - floorVal));
        } else {
          hasil = floorVal;
        }
      } else {
        hasil = Math.min(cap, murni);
      }
    }

    const roundedKatrol = Math.round(clampScore(hasil, 0, 100) * 10) / 10;
    const roundedMurni = Math.round(murni * 10) / 10;
    const delta = Math.round((roundedKatrol - roundedMurni) * 10) / 10;

    return {
      student,
      nilaiMurni: roundedMurni,
      nilaiKatrol: roundedKatrol,
      delta,
      tuntasSebelum: Math.round(roundedMurni) >= kktp,
      tuntasSesudah: Math.round(roundedKatrol) >= kktp,
    };
  });
}

export interface LegerStudentRow {
  student: Student;
  subjectScores: Record<
    string,
    {
      nilaiMurni: number | null;
      katrolScore: number | null;
      nilaiDitampilkan: number | null;
      tuntas: boolean | null;
    }
  >;
  jumlahNilai: number;
  rataRata: number | null;
  jumlahMapelDinilai: number;
  peringkat: number | null;
  jumlahTuntas: number;
}

export function calculateClassLeger(
  students: Student[],
  subjects: Subject[],
  assessments: AssessmentColumn[],
  grades: GradeRecord[],
  classId: string,
  useKatrol: boolean,
): LegerStudentRow[] {
  const gradeMap = new Map<string, GradeRecord>();
  for (const g of grades) {
    if (g.classId === classId) {
      gradeMap.set(`${g.subjectId}__${g.studentId}`, g);
    }
  }

  const rows: LegerStudentRow[] = students.map((student) => {
    const subjectScores: LegerStudentRow['subjectScores'] = {};
    let jumlahNilai = 0;
    let jumlahMapelDinilai = 0;
    let jumlahTuntas = 0;

    for (const subject of subjects) {
      const subjectAssessments = assessments.filter(
        (a) => a.classId === classId && a.subjectId === subject.id,
      );
      const record = gradeMap.get(`${subject.id}__${student.id}`);
      const summary = calculateStudentSubjectSummary(
        student,
        subject,
        subjectAssessments,
        record,
      );

      const nilaiDitampilkan = useKatrol
        ? summary.nilaiAkhir
        : summary.nilaiMurni;

      const tuntas =
        nilaiDitampilkan !== null
          ? Math.round(nilaiDitampilkan) >= subject.kktp
          : null;

      subjectScores[subject.id] = {
        nilaiMurni: summary.nilaiMurni,
        katrolScore: summary.katrolScore,
        nilaiDitampilkan,
        tuntas,
      };

      if (nilaiDitampilkan !== null) {
        jumlahNilai += nilaiDitampilkan;
        jumlahMapelDinilai += 1;
        if (tuntas) {
          jumlahTuntas += 1;
        }
      }
    }

    const roundedSum = Math.round(jumlahNilai * 10) / 10;
    const rataRata =
      jumlahMapelDinilai > 0
        ? Math.round((jumlahNilai / jumlahMapelDinilai) * 100) / 100
        : null;

    return {
      student,
      subjectScores,
      jumlahNilai: roundedSum,
      rataRata,
      jumlahMapelDinilai,
      peringkat: null,
      jumlahTuntas,
    };
  });

  // Compute rank based on rataRata (descending), then jumlahNilai (descending)
  const ranked = [...rows]
    .filter((r) => r.rataRata !== null)
    .sort((a, b) => {
      if ((b.rataRata ?? 0) !== (a.rataRata ?? 0)) {
        return (b.rataRata ?? 0) - (a.rataRata ?? 0);
      }
      return b.jumlahNilai - a.jumlahNilai;
    });

  const rankMap = new Map<string, number>();
  ranked.forEach((row, idx) => {
    if (idx > 0) {
      const prev = ranked[idx - 1];
      if (
        prev.rataRata === row.rataRata &&
        prev.jumlahNilai === row.jumlahNilai
      ) {
        rankMap.set(row.student.id, rankMap.get(prev.student.id) ?? idx + 1);
        return;
      }
    }
    rankMap.set(row.student.id, idx + 1);
  });

  return rows.map((row) => ({
    ...row,
    peringkat: rankMap.get(row.student.id) ?? null,
  }));
}

export function exportToCSV(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
): void {
  const escapeCell = (val: string | number | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];

  // UTF-8 BOM so Microsoft Excel reads Indonesian characters & columns cleanly
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
