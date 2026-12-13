/**
 * subjects.config.js
 * Daftar mata pelajaran standar per jenjang (SD/MI, SMP/MTs, SLTA SMA/MA & SMK/MAK).
 */

export const STANDARD_SUBJECTS = [
  'Matematika',
  'Biologi',
  'Sejarah',
  'Sejarah Tingkat Lanjut',
  'Fisika',
  'Bahasa Inggris',
  'Bahasa Indonesia',
  'Pendidikan Pancasila',
  'PAIBP',
  'Sosiologi',
  'Ekonomi',
  'Seni Rupa',
  'Kimia',
  'PJOK',
  'Prakarya',
  'TIK',
  'Geografi'
];

export const SUBJECTS_BY_JENJANG = {
  SD: [
    'Bahasa Indonesia',
    'Matematika',
    'Pendidikan Pancasila',
    'PAIBP',
    'IPAS',
    'PJOK',
    'Seni Budaya',
    'Bahasa Inggris',
    'Muatan Lokal'
  ],
  SMP: [
    'Bahasa Indonesia',
    'Matematika',
    'Ilmu Pengetahuan Alam (IPA)',
    'Ilmu Pengetahuan Sosial (IPS)',
    'Bahasa Inggris',
    'Pendidikan Pancasila',
    'PAIBP',
    'Informatika',
    'PJOK',
    'Seni Budaya / Prakarya'
  ],
  SMA: STANDARD_SUBJECTS,
  SMK: [
    'Bahasa Indonesia',
    'Matematika',
    'Bahasa Inggris',
    'Pendidikan Pancasila',
    'PAIBP',
    'Sejarah',
    'Informatika',
    'PJOK',
    'Projek IPAS',
    'Dasar-Dasar Program Keahlian',
    'Konsentrasi Keahlian',
    'Projek Kreatif dan Kewirausahaan'
  ]
};

export function getSubjectsForJenjang(jenjangId = 'SMA') {
  const key = String(jenjangId || 'SMA').trim().toUpperCase();
  return SUBJECTS_BY_JENJANG[key] || STANDARD_SUBJECTS;
}

export function createDefaultSchedulesSeed(nowIso = new Date().toISOString(), jenjangId = 'SMA') {
  const key = String(jenjangId || 'SMA').trim().toUpperCase();

  const smaSlots = [
    { hari: 'Senin', tanggal: '2026-12-07', jamMulai: '07:30', jamSelesai: '09:30', sesi: '1', mataPelajaran: 'Bahasa Indonesia' },
    { hari: 'Senin', tanggal: '2026-12-07', jamMulai: '10:00', jamSelesai: '11:30', sesi: '2', mataPelajaran: 'Pendidikan Pancasila' },
    { hari: 'Senin', tanggal: '2026-12-07', jamMulai: '12:30', jamSelesai: '14:00', sesi: '3', mataPelajaran: 'PAIBP' },
    { hari: 'Selasa', tanggal: '2026-12-08', jamMulai: '07:30', jamSelesai: '09:30', sesi: '1', mataPelajaran: 'Matematika' },
    { hari: 'Selasa', tanggal: '2026-12-08', jamMulai: '10:00', jamSelesai: '12:00', sesi: '2', mataPelajaran: 'Bahasa Inggris' },
    { hari: 'Selasa', tanggal: '2026-12-08', jamMulai: '12:30', jamSelesai: '14:00', sesi: '3', mataPelajaran: 'PJOK' },
    { hari: 'Rabu', tanggal: '2026-12-09', jamMulai: '07:30', jamSelesai: '09:30', sesi: '1', mataPelajaran: 'Fisika' },
    { hari: 'Rabu', tanggal: '2026-12-09', jamMulai: '10:00', jamSelesai: '12:00', sesi: '2', mataPelajaran: 'Kimia' },
    { hari: 'Rabu', tanggal: '2026-12-09', jamMulai: '12:30', jamSelesai: '14:00', sesi: '3', mataPelajaran: 'Biologi' },
    { hari: 'Kamis', tanggal: '2026-12-10', jamMulai: '07:30', jamSelesai: '09:30', sesi: '1', mataPelajaran: 'Ekonomi' },
    { hari: 'Kamis', tanggal: '2026-12-10', jamMulai: '10:00', jamSelesai: '12:00', sesi: '2', mataPelajaran: 'Sosiologi' },
    { hari: 'Kamis', tanggal: '2026-12-10', jamMulai: '12:30', jamSelesai: '14:00', sesi: '3', mataPelajaran: 'Geografi' },
    { hari: 'Jumat', tanggal: '2026-12-11', jamMulai: '07:30', jamSelesai: '09:00', sesi: '1', mataPelajaran: 'Sejarah' },
    { hari: 'Jumat', tanggal: '2026-12-11', jamMulai: '09:30', jamSelesai: '11:00', sesi: '2', mataPelajaran: 'Sejarah Tingkat Lanjut' },
    { hari: 'Sabtu', tanggal: '2026-12-12', jamMulai: '07:30', jamSelesai: '09:00', sesi: '1', mataPelajaran: 'TIK' },
    { hari: 'Sabtu', tanggal: '2026-12-12', jamMulai: '09:30', jamSelesai: '11:00', sesi: '2', mataPelajaran: 'Seni Rupa' },
    { hari: 'Sabtu', tanggal: '2026-12-12', jamMulai: '11:30', jamSelesai: '13:00', sesi: '3', mataPelajaran: 'Prakarya' }
  ];

  if (key === 'SMA' || !SUBJECTS_BY_JENJANG[key]) {
    return smaSlots.map((item, idx) => ({
      id: `jdw_${idx + 1}`,
      ...item,
      tingkat: 'Semua',
      jurusan: 'Semua',
      keterangan: 'Semua Ruang',
      updatedAt: nowIso
    }));
  }

  const days = [
    ['Senin', '2026-12-07'],
    ['Selasa', '2026-12-08'],
    ['Rabu', '2026-12-09'],
    ['Kamis', '2026-12-10'],
    ['Jumat', '2026-12-11'],
    ['Sabtu', '2026-12-12']
  ];
  const sessionTimes = [
    { sesi: '1', jamMulai: '07:30', jamSelesai: '09:00' },
    { sesi: '2', jamMulai: '09:30', jamSelesai: '11:00' }
  ];

  return SUBJECTS_BY_JENJANG[key].map((mataPelajaran, idx) => {
    const day = days[Math.floor(idx / 2) % days.length];
    const slot = sessionTimes[idx % 2];
    return {
      id: `jdw_${idx + 1}`,
      hari: day[0],
      tanggal: day[1],
      jamMulai: slot.jamMulai,
      jamSelesai: slot.jamSelesai,
      sesi: slot.sesi,
      mataPelajaran,
      tingkat: 'Semua',
      jurusan: 'Semua',
      keterangan: 'Semua Ruang',
      updatedAt: nowIso
    };
  });
}
