/**
 * jenjang.config.js
 * Konfigurasi jenjang pendidikan resmi: SD/MI, SMP/MTs, dan SLTA (SMA/MA & SMK/MAK).
 */

export const JENJANG_LIST = [
  {
    id: 'SD',
    group: 'SD',
    label: 'SD / MI Sederajat',
    shortLabel: 'SD/MI',
    idNumberLabel: 'NISN',
    tingkatOptions: ['Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6'],
    sampleRombels: ['6A', '6B', '5A', '5B'],
    showJurusan: false,
    jurusanLabel: 'Rombel',
    defaultExamTitle: 'ASESMEN SUMATIF AKHIR SEMESTER',
    defaultHeadTitle: 'Ketua Panitia Ujian'
  },
  {
    id: 'SMP',
    group: 'SMP',
    label: 'SMP / MTs Sederajat',
    shortLabel: 'SMP/MTs',
    idNumberLabel: 'NISN',
    tingkatOptions: ['Kelas 7', 'Kelas 8', 'Kelas 9'],
    sampleRombels: ['7A', '7B', '8A', '8B', '9A', '9B'],
    showJurusan: false,
    jurusanLabel: 'Rombel',
    defaultExamTitle: 'ASESMEN SUMATIF AKHIR SEMESTER',
    defaultHeadTitle: 'Ketua Panitia Ujian'
  },
  {
    id: 'SMA',
    group: 'SLTA',
    label: 'SLTA — SMA / MA Sederajat',
    shortLabel: 'SMA/MA',
    idNumberLabel: 'NISN',
    tingkatOptions: ['Kelas 10', 'Kelas 11', 'Kelas 12'],
    sampleRombels: ['X-M1', 'X-M2', 'XI-M1', 'XI-M2', 'XII-M1', 'XII-M2'],
    showJurusan: true,
    jurusanLabel: 'Peminatan / Fase',
    defaultExamTitle: 'ASESMEN SUMATIF AKHIR SEMESTER',
    defaultHeadTitle: 'Ketua Panitia Ujian'
  },
  {
    id: 'SMK',
    group: 'SLTA',
    label: 'SLTA — SMK / MAK',
    shortLabel: 'SMK/MAK',
    idNumberLabel: 'NISN',
    tingkatOptions: ['Kelas 10', 'Kelas 11', 'Kelas 12', 'Kelas 13'],
    sampleRombels: ['X TKJ 1', 'X AKL 1', 'XI TKJ 1', 'XI AKL 1', 'XII TKJ 1', 'XII AKL 1'],
    showJurusan: true,
    jurusanLabel: 'Kompetensi Keahlian',
    defaultExamTitle: 'ASESMEN SUMATIF & UJI KOMPETENSI',
    defaultHeadTitle: 'Ketua Panitia Ujian'
  }
];

export const ALLOWED_JENJANG_IDS = JENJANG_LIST.map(j => j.id);

export function normalizeJenjangId(jenjangId) {
  const clean = String(jenjangId || '').trim().toUpperCase();
  if (clean === 'SLTA' || clean === 'MA') return 'SMA';
  if (clean === 'MAK') return 'SMK';
  if (clean === 'MI') return 'SD';
  if (clean === 'MTS') return 'SMP';
  return ALLOWED_JENJANG_IDS.includes(clean) ? clean : 'SMA';
}

export function getJenjangConfig(jenjangId) {
  const norm = normalizeJenjangId(jenjangId);
  return JENJANG_LIST.find(j => j.id === norm) || JENJANG_LIST[2]; // default SMA
}
