import type { Subject } from '../types/curriculum.ts';

interface CurriculumRule {
  rank: number;
  codes: string[];
  patterns: RegExp[];
}

const KURIKULUM_ORDER_RULES: CurriculumRule[] = [
  {
    rank: 1,
    codes: ['PAI', 'PABP', 'PAB', 'PA', 'PAK', 'PAKH', 'PAKB', 'PAG'],
    patterns: [/\bpendidikan agama\b/i, /\bagama\b/i, /\bbudi pekerti\b/i, /\bpabp\b/i, /\bpai\b/i],
  },
  {
    rank: 2,
    codes: ['PP', 'PPKN', 'PKN'],
    patterns: [/\bpendidikan pancasila\b/i, /\bppkn\b/i, /\bpkn\b/i, /\bpancasila\b/i],
  },
  {
    rank: 3,
    codes: ['IND', 'BIND', 'BIN', 'BI'],
    patterns: [/\bbahasa indonesia\b/i, /\bb\.?\s*indonesia\b/i],
  },
  {
    rank: 4,
    codes: ['MAT', 'MTK', 'MATL'],
    patterns: [/\bmatematika\b/i],
  },
  {
    rank: 5,
    codes: ['IPA', 'IPAS'],
    patterns: [/\bilmu pengetahuan alam\b/i, /\bipa\b/i, /\bipas\b/i],
  },
  {
    rank: 6,
    codes: ['FIS'],
    patterns: [/\bfisika\b/i],
  },
  {
    rank: 7,
    codes: ['KIM'],
    patterns: [/\bkimia\b/i],
  },
  {
    rank: 8,
    codes: ['BIO'],
    patterns: [/\bbiologi\b/i],
  },
  {
    rank: 9,
    codes: ['IPS'],
    patterns: [/\bilmu pengetahuan sosial\b/i, /\bips\b/i],
  },
  {
    rank: 10,
    codes: ['SEJ', 'SEJR'],
    patterns: [/\bsejarah\b/i],
  },
  {
    rank: 11,
    codes: ['GEO'],
    patterns: [/\bgeografi\b/i],
  },
  {
    rank: 12,
    codes: ['EKO'],
    patterns: [/\bekonomi\b/i],
  },
  {
    rank: 13,
    codes: ['SOS'],
    patterns: [/\bsosiologi\b/i],
  },
  {
    rank: 14,
    codes: ['ANT'],
    patterns: [/\bantropologi\b/i],
  },
  {
    rank: 15,
    codes: ['ING', 'BING', 'BIG'],
    patterns: [/\bbahasa inggris\b/i, /\bb\.?\s*inggris\b/i],
  },
  {
    rank: 16,
    codes: ['PJOK', 'PENJAS', 'OR'],
    patterns: [/\bpendidikan jasmani\b/i, /\bpjok\b/i, /\bpenjas\b/i, /\bolahraga\b/i],
  },
  {
    rank: 17,
    codes: ['INF', 'TIK', 'INFOR'],
    patterns: [/\binformatika\b/i, /\btik\b/i, /\bkomputer\b/i],
  },
  {
    rank: 18,
    codes: ['SBK', 'SBD', 'SBDP', 'SENI', 'PRK', 'PRA', 'PKWU'],
    patterns: [/\bseni\b/i, /\bsbk\b/i, /\bsbdp\b/i, /\bprakarya\b/i, /\bkewirausahaan\b/i, /\bpkwu\b/i],
  },
  {
    rank: 19,
    codes: ['MLK', 'MULOK', 'BDAE', 'BDR', 'BJW', 'BSU', 'BAR', 'BTA', 'BTQ'],
    patterns: [
      /\bmuatan lokal\b/i,
      /\bmulok\b/i,
      /\bbahasa daerah\b/i,
      /\bb\.?\s*daerah\b/i,
      /\bbahasa jawa\b/i,
      /\bbahasa sunda\b/i,
      /\bbahasa bali\b/i,
      /\bbahasa madura\b/i,
      /\bbta\b/i,
      /\bbtq\b/i,
      /\bbaca tulis\b/i,
    ],
  },
];

export function getCurriculumOrderRank(subject: Pick<Subject, 'kode' | 'nama'>): number {
  const cleanCode = subject.kode.trim().toUpperCase();
  const cleanName = subject.nama.trim();

  for (const rule of KURIKULUM_ORDER_RULES) {
    if (rule.codes.includes(cleanCode)) {
      return rule.rank;
    }
    if (rule.patterns.some((pattern) => pattern.test(cleanName))) {
      return rule.rank;
    }
  }
  return 999;
}

export function sortSubjectsByCurriculum(subjects: Subject[]): Subject[] {
  return subjects
    .map((sub, originalIndex) => ({
      sub,
      originalIndex,
      rank: getCurriculumOrderRank(sub),
    }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.originalIndex - b.originalIndex;
    })
    .map((item) => item.sub);
}
