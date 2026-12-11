/**
 * validators.js
 * Validasi input (NISN 10 digit, nama kapital, URL GAS, sanitasi Data URL gambar),
 * helper izin RBAC, dan deteksi bentrok jadwal pengawas & ruang ujian.
 */

import { normalizeRombelName } from '../config/rombels.config.js';
import { normalizeJenjangId } from '../config/jenjang.config.js';
import { APP_CONFIG } from '../config/app.config.js';

export const VALID_ROLES = ['Super Admin', 'Admin', 'Operator', 'Panitia'];

export function canManageUsers(user) {
  return user?.role === 'Super Admin';
}

export function canManageSettings(user) {
  return user?.role === 'Super Admin' || user?.role === 'Admin';
}

export function canEditData(user) {
  return user?.role === 'Super Admin' || user?.role === 'Admin' || user?.role === 'Operator';
}

export function parseTimeToMinutes(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function normalizeStudentName(name) {
  return String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function isValidNisn(nisn) {
  return /^\d{10}$/.test(String(nisn ?? '').trim());
}

/**
 * Memastikan string gambar hanya berupa kosong atau Data URL PNG/JPEG/WebP base64 murni.
 */
export function sanitizeImageDataUrl(value, maxLength = APP_CONFIG.MAX_ASSET_DATA_URL_LENGTH, label = 'Gambar') {
  const clean = String(value ?? '').trim();
  if (!clean) return '';
  const compact = clean.replace(/\s+/g, '');
  if (compact.length > maxLength) {
    throw new Error(`${label} melebihi batas ukuran penyimpanan (${Math.round(maxLength / 1024)} KB). Gunakan fitur Crop terlebih dahulu.`);
  }
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(compact)) {
    throw new Error(`Format ${label} tidak valid. Hanya gambar PNG, JPEG, atau WebP hasil crop yang diizinkan.`);
  }
  return compact;
}

/**
 * Mengembalikan Data URL gambar yang aman untuk atribut HTML/CSS, atau string kosong jika tidak valid.
 */
export function safeImageAttr(value) {
  const compact = String(value ?? '').trim().replace(/\s+/g, '');
  if (!compact) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(compact)) {
    return compact;
  }
  return '';
}

export function assertValidStudentPayload(student) {
  const nama = normalizeStudentName(student?.nama);
  if (!nama) {
    throw new Error('Nama peserta wajib diisi.');
  }
  const nisn = String(student?.nisn ?? '').trim();
  if (!isValidNisn(nisn)) {
    throw new Error(`NISN "${nisn || '(kosong)'}" wajib terdiri dari tepat 10 digit angka (contoh: 0081234501).`);
  }

  const cleanFoto = student?.foto !== undefined
    ? sanitizeImageDataUrl(student.foto, APP_CONFIG.MAX_STUDENT_PHOTO_LENGTH, 'Pas foto siswa')
    : undefined;

  return {
    id: student?.id ? String(student.id).trim() : '',
    noUrutDapodik: student?.noUrutDapodik !== undefined ? String(student.noUrutDapodik).trim() : undefined,
    noPeserta: student?.noPeserta !== undefined ? String(student.noPeserta).trim() : undefined,
    nis: student?.nis !== undefined ? String(student.nis).trim() : undefined,
    nisn,
    nama,
    jk: student?.jk !== undefined ? (String(student.jk).trim().toUpperCase() === 'P' ? 'P' : 'L') : undefined,
    tempatLahir: student?.tempatLahir !== undefined ? String(student.tempatLahir).trim() : undefined,
    tanggalLahir: student?.tanggalLahir !== undefined ? String(student.tanggalLahir).trim() : undefined,
    jenjang: student?.jenjang !== undefined ? normalizeJenjangId(student.jenjang) : undefined,
    tingkat: student?.tingkat !== undefined ? String(student.tingkat).trim() : undefined,
    kelas: student?.kelas !== undefined ? normalizeRombelName(student.kelas) : undefined,
    jurusan: student?.jurusan !== undefined ? String(student.jurusan).trim() : undefined,
    ruang: student?.ruang !== undefined ? String(student.ruang).trim() : undefined,
    noKursi: student?.noKursi !== undefined ? String(student.noKursi).trim() : undefined,
    sesi: student?.sesi !== undefined ? String(student.sesi).trim() : undefined,
    status: student?.status !== undefined ? String(student.status).trim() : undefined,
    ...(cleanFoto !== undefined ? { foto: cleanFoto } : {})
  };
}

/**
 * Mendeteksi:
 * 1. Pengawas yang ditugaskan ganda pada tanggal & sesi/waktu yang bertabrakan di ruang berbeda.
 * 2. Ruang yang dijadwalkan ganda pada tanggal & sesi/waktu yang bertabrakan.
 */
export function findSupervisorConflicts(supervisorSchedules = []) {
  const conflicts = {};

  const addConflict = (id, msg) => {
    if (!conflicts[id]) conflicts[id] = [];
    if (!conflicts[id].includes(msg)) conflicts[id].push(msg);
  };

  for (let i = 0; i < supervisorSchedules.length; i++) {
    const a = supervisorSchedules[i];
    if (a.pengawas1Id && a.pengawas2Id && a.pengawas1Id === a.pengawas2Id) {
      addConflict(a.id, 'Pengawas 1 dan Pengawas 2 tidak boleh orang yang sama.');
    }

    for (let j = i + 1; j < supervisorSchedules.length; j++) {
      const b = supervisorSchedules[j];
      if (!a.tanggal || a.tanggal !== b.tanggal) continue;

      const sameSesi = String(a.sesi || '') === String(b.sesi || '');
      const aStart = parseTimeToMinutes(a.jamMulai);
      const aEnd = parseTimeToMinutes(a.jamSelesai);
      const bStart = parseTimeToMinutes(b.jamMulai);
      const bEnd = parseTimeToMinutes(b.jamSelesai);

      let timeOverlap = sameSesi;
      if (aStart !== null && aEnd !== null && bStart !== null && bEnd !== null) {
        timeOverlap = aStart < bEnd && bStart < aEnd;
      }

      if (!timeOverlap) continue;

      if (a.ruang && b.ruang && String(a.ruang).trim().toLowerCase() === String(b.ruang).trim().toLowerCase()) {
        addConflict(a.id, `Ruang ${a.ruang} dijadwalkan ganda pada jam yang sama.`);
        addConflict(b.id, `Ruang ${b.ruang} dijadwalkan ganda pada jam yang sama.`);
      }

      const aSups = [a.pengawas1Id, a.pengawas2Id].filter(Boolean);
      const bSups = [b.pengawas1Id, b.pengawas2Id].filter(Boolean);
      const shared = aSups.filter(id => bSups.includes(id));

      if (shared.length > 0) {
        addConflict(a.id, `Bentrok pengawas dengan ${b.ruang} (${b.jamMulai || 'Sesi ' + b.sesi}-${b.jamSelesai || ''}).`);
        addConflict(b.id, `Bentrok pengawas dengan ${a.ruang} (${a.jamMulai || 'Sesi ' + a.sesi}-${a.jamSelesai || ''}).`);
      }
    }
  }

  return conflicts;
}

export function isValidGasWebAppUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return true; // kosong = demo mode
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(trimmed);
}
