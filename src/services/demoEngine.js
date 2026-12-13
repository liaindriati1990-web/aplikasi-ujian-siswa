/**
 * demoEngine.js
 * Simulasi backend lokal (persisten via localStorage) yang 100% paritas dengan Code.gs v2.1:
 * - Single Source of Truth (SSOT) penempatan kursi & ruang di db.students
 * - RBAC tegas (Super Admin, Admin, Operator, Panitia)
 * - Sesi token eksak, rate-limiting login, pencabutan sesi otomatis, & sanitasi gambar XSS
 */

import { APP_CONFIG } from '../config/app.config.js';
import { normalizeJenjangId } from '../config/jenjang.config.js';
import { createDefaultSchedulesSeed } from '../config/subjects.config.js';
import { STANDARD_ROOMS } from '../config/rooms.config.js';
import { uid } from '../utils/dom.js';
import {
  assertValidStudentPayload,
  normalizeStudentName,
  sanitizeImageDataUrl,
  VALID_ROLES
} from '../utils/validators.js';

const ALLOWED_SETTING_KEYS = [
  'jenjang', 'namaInstansi', 'namaSekolah', 'npsn', 'alamat', 'kota',
  'telepon', 'email', 'website', 'namaUjian', 'tahunAjaran', 'tanggalCetak',
  'kepalaSekolah', 'nipKepala', 'jabatanPenandatangan', 'judulKartu',
  'themeId', 'landingOverlayOpacity', 'landingHeadline', 'landingSubtitle',
  'showQrOnCard', 'showPhotoOnCard', 'cardBackMode',
  'activeExamPeriodKey', 'activeExamCode', 'activeExamYear', 'activeExamSemester'
];

const VALID_THEMES = ['ocean-indigo', 'emerald-teal', 'royal-sunset'];
const VALID_CARD_BACK_MODES = ['rules', 'schedule', 'both'];
const ALLOWED_ASSET_KEYS = ['logoInstansi', 'logoSekolah', 'cardBgFront', 'cardBgBack', 'landingBg'];

const loginFailures = new Map();

function createSeedDb() {
  const now = new Date().toISOString();
  return {
    settings: {
      jenjang: 'SMA',
      namaInstansi: 'PEMERINTAH PROVINSI / DINAS PENDIDIKAN',
      namaSekolah: 'SMA NUSANTARA MANDIRI',
      npsn: '20109988',
      alamat: 'Jl. Pendidikan No. 10, Kecamatan Harapan',
      kota: 'Kota Nusantara',
      telepon: '(021) 555-0199',
      email: 'panitia@smanusantara.sch.id',
      website: 'www.smanusantara.sch.id',
      namaUjian: 'ASESMEN SUMATIF AKHIR SEMESTER GANJIL',
      tahunAjaran: '2026/2027',
      tanggalCetak: 'Desember 2026',
      kepalaSekolah: 'Drs. Ahmad Budiman, M.Pd.',
      nipKepala: '19750412 200003 1 004',
      jabatanPenandatangan: 'Ketua Panitia Ujian',
      judulKartu: 'KARTU PESERTA UJIAN',
      themeId: 'ocean-indigo',
      landingOverlayOpacity: '0.72',
      landingHeadline: 'Sistem Administrasi Kartu dan Ujian Sekolah',
      landingSubtitle: 'Aplikasi administrasi ujian terpadu untuk jenjang SD/MI, SMP/MTs, dan SLTA guna mengelola data peserta, mencetak kartu ujian ukuran 8,5 × 5,5 cm, menyusun denah tempat duduk, jadwal pengawas, dan daftar hadir.',
      showQrOnCard: 'true',
      showPhotoOnCard: 'true',
      cardBackMode: 'rules',
      activeExamPeriodKey: '',
      activeExamCode: 'SAS',
      activeExamYear: '2026',
      activeExamSemester: '1'
    },
    assets: {
      logoInstansi: '',
      logoSekolah: '',
      cardBgFront: '',
      cardBgBack: '',
      landingBg: ''
    },
    users: [
      {
        id: 'usr_admin_1',
        username: 'admin',
        name: 'Administrator Utama',
        role: 'Super Admin',
        password: 'admin123',
        active: true,
        lastLogin: now,
        createdAt: now
      },
      {
        id: 'usr_op_1',
        username: 'operator',
        name: 'Operator Panitia Ujian',
        role: 'Operator',
        password: 'operator123',
        active: true,
        lastLogin: '',
        createdAt: now
      }
    ],
    sessions: [],
    students: [],
    rules: [
      { id: 'rule_1', urutan: 1, isi: 'Peserta ujian wajib hadir di ruang ujian paling lambat 15 menit sebelum ujian dimulai.', aktif: true, updatedAt: now },
      { id: 'rule_2', urutan: 2, isi: 'Peserta wajib membawa dan menunjukkan Kartu Tanda Peserta Ujian yang sah selama ujian berlangsung.', aktif: true, updatedAt: now },
      { id: 'rule_3', urutan: 3, isi: 'Peserta menempati tempat duduk sesuai dengan nomor peserta dan denah yang telah ditentukan panitia.', aktif: true, updatedAt: now },
      { id: 'rule_4', urutan: 4, isi: 'Dilarang membawa alat komunikasi (HP/smartwatch), catatan, atau perangkat elektronik yang tidak diizinkan.', aktif: true, updatedAt: now },
      { id: 'rule_5', urutan: 5, isi: 'Peserta dilarang bekerja sama, menyontek, atau mengganggu ketertiban selama pelaksanaan ujian.', aktif: true, updatedAt: now },
      { id: 'rule_6', urutan: 6, isi: 'Peserta yang telah selesai mengerjakan sebelum waktu berakhir harap tetap tenang hingga diizinkan keluar oleh pengawas.', aktif: true, updatedAt: now }
    ],
    seating: STANDARD_ROOMS.map(ruang => ({
      ruang,
      namaRuang: ruang,
      rows: 5,
      cols: 4,
      layoutType: 'regular',
      deskGap: 'single',
      updatedAt: now
    })),
    schedules: createDefaultSchedulesSeed(now, 'SMA'),
    supervisors: [
      { id: 'pgw_1', kode: 'P-01', nama: 'Budi Santoso, S.Pd.', nip: '19820315 200903 1 002', jabatan: 'Guru Matematika', noHp: '081234567801', updatedAt: now },
      { id: 'pgw_2', kode: 'P-02', nama: 'Rina Marlina, M.Pd.', nip: '19850721 201001 2 011', jabatan: 'Guru Bahasa Indonesia', noHp: '081234567802', updatedAt: now },
      { id: 'pgw_3', kode: 'P-03', nama: 'Hendra Wijaya, S.Kom.', nip: '19900112 201903 1 006', jabatan: 'Guru Informatika', noHp: '081234567803', updatedAt: now },
      { id: 'pgw_4', kode: 'P-04', nama: 'Dewi Lestari, S.Si.', nip: '19881104 201502 2 004', jabatan: 'Guru Kimia', noHp: '081234567804', updatedAt: now },
      { id: 'pgw_5', kode: 'P-05', nama: 'Agus Setiawan, S.Pd.', nip: '19870509 201212 1 001', jabatan: 'Guru Fisika', noHp: '081234567805', updatedAt: now },
      { id: 'pgw_6', kode: 'P-06', nama: 'Siti Aminah, S.Pd.', nip: '19910818 201903 2 009', jabatan: 'Guru Ekonomi', noHp: '081234567806', updatedAt: now }
    ],
    supervisorSchedules: [
      {
        id: 'jpw_1',
        tanggal: '2026-12-07',
        jamMulai: '07:30',
        jamSelesai: '09:30',
        sesi: '1',
        ruang: 'Ruang 1',
        mataPelajaran: 'Bahasa Indonesia',
        pengawas1Id: 'pgw_1',
        pengawas2Id: '',
        catatan: 'Pengawas hadir 15 menit lebih awal',
        updatedAt: now
      },
      {
        id: 'jpw_2',
        tanggal: '2026-12-07',
        jamMulai: '07:30',
        jamSelesai: '09:30',
        sesi: '1',
        ruang: 'Ruang 2',
        mataPelajaran: 'Bahasa Indonesia',
        pengawas1Id: 'pgw_3',
        pengawas2Id: '',
        catatan: '',
        updatedAt: now
      }
    ],
    attendance: [],
    examArchives: []
  };
}

let memoryFallbackDb = null;

function readDb() {
  try {
    const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.DEMO_DB);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.sessions)) parsed.sessions = [];
      if (!Array.isArray(parsed.examArchives)) parsed.examArchives = [];
      if (parsed.settings) {
        parsed.settings.jenjang = normalizeJenjangId(parsed.settings.jenjang);
      }
      return parsed;
    }
    const seed = createSeedDb();
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.DEMO_DB, JSON.stringify(seed));
    return seed;
  } catch {
    if (!memoryFallbackDb) memoryFallbackDb = createSeedDb();
    return memoryFallbackDb;
  }
}

function writeDb(db) {
  try {
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.DEMO_DB, JSON.stringify(db));
  } catch {
    memoryFallbackDb = db;
  }
}

function publicUsers(users) {
  return users.map(u => ({
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    active: u.active !== false,
    lastLogin: u.lastLogin,
    createdAt: u.createdAt
  }));
}

function deriveSeatingWithStudents(seatingList = [], students = []) {
  const roomSet = new Set();
  seatingList.forEach(d => { if (d && d.ruang) roomSet.add(d.ruang); });
  students.forEach(s => {
    if (s && s.ruang && (s.status || 'Aktif') !== 'Nonaktif') {
      roomSet.add(String(s.ruang).trim());
    }
  });

  const sortedRooms = [...roomSet].sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
  return sortedRooms.map(ruang => {
    const cfg = seatingList.find(d => d.ruang === ruang) || {};
    const assignments = {};
    students.forEach(s => {
      if ((s.status || 'Aktif') === 'Nonaktif') return;
      if (String(s.ruang || '').trim() === ruang && String(s.noKursi || '').trim()) {
        assignments[String(s.noKursi).trim()] = s.id;
      }
    });
    const maxSeat = Object.keys(assignments).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
    const cols = Math.max(2, Number(cfg.cols || 4));
    const rows = Math.max(Number(cfg.rows || 5), Math.ceil(maxSeat / cols) || 5);
    return {
      ruang,
      namaRuang: cfg.namaRuang || ruang,
      rows,
      cols,
      layoutType: cfg.layoutType || 'regular',
      deskGap: cfg.deskGap || 'single',
      assignments,
      updatedAt: cfg.updatedAt || ''
    };
  });
}

function applyAssignmentsToStudents(students, ruang, assignments, now) {
  if (!assignments || typeof assignments !== 'object') return;
  const seatByStudent = new Map();
  Object.entries(assignments).forEach(([seatNo, sid]) => {
    if (sid) seatByStudent.set(String(sid).trim(), String(seatNo).trim());
  });

  students.forEach(s => {
    if (seatByStudent.has(s.id)) {
      s.ruang = ruang;
      s.noKursi = seatByStudent.get(s.id);
      s.updatedAt = now;
    } else if (s.ruang === ruang && seatByStudent.size > 0) {
      s.noKursi = '';
      s.updatedAt = now;
    }
  });
}

function requireDemoAuth(db, token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    throw new Error('UNAUTHORIZED: Sesi tidak ditemukan. Silakan login kembali.');
  }
  const nowMs = Date.now();
  const session = (db.sessions || []).find(s => s.token === cleanToken && Number(s.expiresAt) > nowMs);
  if (!session) {
    throw new Error('UNAUTHORIZED: Sesi berakhir atau tidak valid. Silakan login kembali.');
  }
  const liveUser = db.users.find(u => u.id === session.userId);
  if (!liveUser || liveUser.active === false) {
    throw new Error('UNAUTHORIZED: Akun tidak aktif atau telah dihapus.');
  }
  return {
    id: liveUser.id,
    username: liveUser.username,
    name: liveUser.name,
    role: VALID_ROLES.includes(liveUser.role) ? liveUser.role : 'Panitia'
  };
}

function requireDemoRole(actor, allowedRoles) {
  if (!actor || !allowedRoles.includes(actor.role)) {
    throw new Error(`FORBIDDEN: Peran akun Anda (${actor?.role || 'Tamu'}) tidak memiliki izin untuk aksi ini.`);
  }
}

function revokeDemoSessions(db, userId, keepToken = '') {
  db.sessions = (db.sessions || []).filter(s => {
    if (s.userId !== userId) return true;
    if (keepToken && s.token === keepToken) return true;
    return false;
  });
}

export async function runDemoAction(action, payload = {}, token = '') {
  if (action === 'resetDemoData') {
    loginFailures.clear();
    const fresh = createSeedDb();
    writeDb(fresh);
    return fresh;
  }

  const db = readDb();
  const now = new Date().toISOString();

  if (action === 'ping') {
    return { app: APP_CONFIG.APP_NAME, version: APP_CONFIG.APP_VERSION, mode: 'demo', timestamp: now };
  }

  if (action === 'publicBootstrap') {
    return { settings: db.settings, assets: db.assets };
  }

  if (action === 'login') {
    const uname = String(payload.username || '').trim().toLowerCase();
    const pwd = String(payload.password || '');
    if (!uname || !pwd) throw new Error('Username dan password wajib diisi.');

    const failRec = loginFailures.get(uname);
    if (failRec && failRec.count >= 5 && Date.now() - failRec.firstAt < 10 * 60 * 1000) {
      throw new Error('Terlalu banyak percobaan login gagal. Silakan tunggu 10 menit lalu coba kembali.');
    }

    const user = db.users.find(u => u.username.toLowerCase() === uname);
    if (!user || user.password !== pwd) {
      const prev = loginFailures.get(uname);
      const expired = prev && Date.now() - prev.firstAt >= 10 * 60 * 1000;
      loginFailures.set(uname, {
        count: (!prev || expired) ? 1 : prev.count + 1,
        firstAt: (!prev || expired) ? Date.now() : prev.firstAt
      });
      throw new Error('Username atau password tidak sesuai.');
    }
    if (user.active === false) {
      throw new Error('Akun ini sedang dinonaktifkan.');
    }

    loginFailures.delete(uname);
    user.lastLogin = now;
    const demoToken = `demo_${uid('tok')}_${Math.random().toString(36).slice(2, 10)}`;
    const ttlMs = 24 * 60 * 60 * 1000;
    db.sessions = (db.sessions || []).filter(s => Number(s.expiresAt) > Date.now());
    db.sessions.push({
      token: demoToken,
      userId: user.id,
      expiresAt: Date.now() + ttlMs,
      createdAt: now
    });
    writeDb(db);
    return {
      token: demoToken,
      user: { id: user.id, username: user.username, name: user.name, role: user.role }
    };
  }

  if (action === 'logout') {
    db.sessions = (db.sessions || []).filter(s => s.token !== token);
    writeDb(db);
    return { ok: true };
  }

  const actor = requireDemoAuth(db, token);
  const WRITE_DATA_ROLES = ['Super Admin', 'Admin', 'Operator'];
  const SETTINGS_ROLES = ['Super Admin', 'Admin'];
  const SUPER_ROLES = ['Super Admin'];

  switch (action) {
    case 'getAdminBootstrap': {
      return {
        user: actor,
        settings: db.settings,
        assets: db.assets,
        students: db.students,
        exam: {
          rules: db.rules,
          seating: deriveSeatingWithStudents(db.seating, db.students),
          schedules: db.schedules,
          supervisors: db.supervisors,
          supervisorSchedules: db.supervisorSchedules,
          attendance: db.attendance
        },
        examArchives: db.examArchives || [],
        users: actor.role === 'Super Admin' ? publicUsers(db.users) : []
      };
    }

    case 'listStudents':
      return db.students;

    case 'saveStudent': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const valid = assertValidStudentPayload(payload);
      const id = valid.id || uid('std');
      const idx = db.students.findIndex(s => s.id === id);
      const existing = idx !== -1 ? db.students[idx] : {};
      const dupNisn = db.students.find(s => s.nisn === valid.nisn && s.id !== id);
      if (dupNisn) {
        throw new Error(`NISN "${valid.nisn}" sudah terdaftar atas nama ${dupNisn.nama}.`);
      }
      const nextStatus = ['Aktif', 'Susulan', 'Nonaktif'].includes(valid.status) ? valid.status : (existing.status || 'Aktif');
      const isDeactivated = nextStatus === 'Nonaktif';
      const record = {
        id,
        noUrutDapodik: String(valid.noUrutDapodik ?? existing.noUrutDapodik ?? ''),
        noPeserta: isDeactivated ? '' : String(valid.noPeserta ?? existing.noPeserta ?? ''),
        nis: String(valid.nis ?? existing.nis ?? ''),
        nisn: valid.nisn,
        nama: normalizeStudentName(valid.nama),
        jk: valid.jk === 'P' ? 'P' : (existing.jk || 'L'),
        tempatLahir: String(valid.tempatLahir ?? existing.tempatLahir ?? ''),
        tanggalLahir: String(valid.tanggalLahir ?? existing.tanggalLahir ?? ''),
        jenjang: normalizeJenjangId(valid.jenjang ?? existing.jenjang ?? db.settings.jenjang),
        tingkat: String(valid.tingkat ?? existing.tingkat ?? ''),
        kelas: valid.kelas !== undefined ? valid.kelas : (existing.kelas || ''),
        jurusan: String(valid.jurusan ?? existing.jurusan ?? ''),
        ruang: isDeactivated ? '' : String(valid.ruang ?? existing.ruang ?? ''),
        noKursi: isDeactivated ? '' : String(valid.noKursi ?? existing.noKursi ?? ''),
        sesi: String(valid.sesi ?? existing.sesi ?? '1'),
        status: nextStatus,
        foto: valid.foto !== undefined
          ? sanitizeImageDataUrl(valid.foto, APP_CONFIG.MAX_STUDENT_PHOTO_LENGTH, 'Pas foto siswa')
          : (existing.foto || ''),
        updatedAt: now
      };
      if (idx === -1) db.students.push(record);
      else db.students[idx] = record;
      writeDb(db);
      return db.students;
    }

    case 'importStudents': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const incoming = Array.isArray(payload.students) ? payload.students : [];
      let list = payload.mode === 'replace' ? [] : [...db.students];
      incoming.forEach(item => {
        if (!item || !item.nama) return;
        const valid = assertValidStudentPayload(item);
        const idx = list.findIndex(e =>
          (valid.id && e.id === valid.id) ||
          (valid.nisn && e.nisn === valid.nisn)
        );
        const existing = idx !== -1 ? list[idx] : {};
        const clean = {
          id: existing.id || valid.id || uid('std'),
          noUrutDapodik: String(valid.noUrutDapodik ?? existing.noUrutDapodik ?? ''),
          noPeserta: String(existing.noPeserta ?? ''),
          nis: String(valid.nis ?? existing.nis ?? ''),
          nisn: valid.nisn,
          nama: normalizeStudentName(valid.nama),
          jk: valid.jk === 'P' ? 'P' : 'L',
          tempatLahir: String(valid.tempatLahir ?? existing.tempatLahir ?? ''),
          tanggalLahir: String(valid.tanggalLahir ?? existing.tanggalLahir ?? ''),
          jenjang: normalizeJenjangId(valid.jenjang ?? existing.jenjang ?? db.settings.jenjang),
          tingkat: String(valid.tingkat ?? existing.tingkat ?? ''),
          kelas: valid.kelas || existing.kelas || '',
          jurusan: String(valid.jurusan ?? existing.jurusan ?? ''),
          ruang: String(existing.ruang ?? ''),
          noKursi: String(existing.noKursi ?? ''),
          sesi: String(existing.sesi ?? '1'),
          status: ['Aktif', 'Susulan', 'Nonaktif'].includes(valid.status) ? valid.status : (existing.status || 'Aktif'),
          foto: existing.foto || '',
          updatedAt: now
        };
        if (idx !== -1) list[idx] = clean;
        else list.push(clean);
      });
      db.students = list;
      writeDb(db);
      return db.students;
    }

    case 'deleteStudent': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const ids = Array.isArray(payload.ids) ? payload.ids : [payload.id];
      db.students = db.students.filter(s => !ids.includes(s.id));
      writeDb(db);
      return db.students;
    }

    case 'bulkUpdateStudents': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const updates = Array.isArray(payload.students) ? payload.students : [];
      updates.forEach(u => {
        const idx = db.students.findIndex(s => s.id === u.id);
        if (idx !== -1) {
          const prev = db.students[idx];
          db.students[idx] = {
            ...prev,
            noPeserta: u.noPeserta !== undefined ? String(u.noPeserta).trim() : prev.noPeserta,
            ruang: u.ruang !== undefined ? String(u.ruang).trim() : prev.ruang,
            noKursi: u.noKursi !== undefined ? String(u.noKursi).trim() : prev.noKursi,
            sesi: u.sesi !== undefined ? String(u.sesi).trim() : prev.sesi,
            nama: u.nama !== undefined ? normalizeStudentName(u.nama) : prev.nama,
            kelas: u.kelas !== undefined ? String(u.kelas).trim() : prev.kelas,
            status: u.status !== undefined && ['Aktif', 'Susulan', 'Nonaktif'].includes(u.status) ? u.status : prev.status,
            updatedAt: now
          };
        }
      });
      writeDb(db);
      return db.students;
    }

    case 'saveExamNumbering': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const examCode = String(payload.examCode || 'SAS').trim().toUpperCase();
      const examYear = String(payload.examYear || '').trim();
      const semester = String(payload.semester || '1').trim();
      if (!examCode || !examYear || !semester) {
        throw new Error('Jenis ujian, tahun, dan semester wajib diisi.');
      }
      const sortMode = payload.sortMode === 'per-abjad' ? 'per-abjad' : 'per-kelas';
      const classOrder = payload.classOrder === 'asc' ? 'asc' : 'desc';
      const startNumber = Math.max(1, Number(payload.startNumber || 1));
      const entries = Array.isArray(payload.entries) ? payload.entries : [];
      const periodKey = `${examCode}-${examYear}-${semester}`;

      if (!Array.isArray(db.examArchives)) db.examArchives = [];
      const existingArchive = db.examArchives.find(a => a.periodKey === periodKey);
      const existingRecMap = new Map((existingArchive?.records || []).map(r => [r.studentId, r]));
      const isSameActivePeriod = db.settings.activeExamPeriodKey === periodKey;
      const isFirstSave = !db.settings.activeExamPeriodKey && !existingArchive;
      const entryMap = new Map(entries.filter(e => e && e.id).map(e => [String(e.id), String(e.noPeserta || '').trim()]));

      const records = [];
      db.students.forEach(s => {
        if ((s.status || 'Aktif') === 'Nonaktif') {
          s.noPeserta = '';
          s.ruang = '';
          s.noKursi = '';
          s.updatedAt = now;
          return;
        }
        const prevRec = existingRecMap.get(s.id);
        const nextNo = entryMap.has(s.id) ? entryMap.get(s.id) : (prevRec?.noPeserta || '');
        let nextRuang = '';
        let nextKursi = '';
        let nextSesi = s.sesi || '1';
        if (prevRec) {
          nextRuang = prevRec.ruang || '';
          nextKursi = prevRec.noKursi || '';
          nextSesi = prevRec.sesi || nextSesi;
        } else if (isSameActivePeriod || isFirstSave) {
          nextRuang = s.ruang || '';
          nextKursi = s.noKursi || '';
        }
        s.noPeserta = nextNo;
        s.ruang = nextRuang;
        s.noKursi = nextKursi;
        s.sesi = nextSesi;
        s.updatedAt = now;
        records.push({
          studentId: s.id,
          nisn: s.nisn || '',
          nama: s.nama || '',
          kelas: s.kelas || '',
          noPeserta: nextNo,
          ruang: nextRuang,
          noKursi: nextKursi,
          sesi: nextSesi
        });
      });

      const archiveObj = {
        periodKey,
        examCode,
        examYear,
        semester,
        sortMode,
        classOrder,
        startNumber,
        updatedAt: now,
        records
      };
      const archIdx = db.examArchives.findIndex(a => a.periodKey === periodKey);
      if (archIdx === -1) db.examArchives.push(archiveObj);
      else db.examArchives[archIdx] = archiveObj;

      db.settings = {
        ...db.settings,
        activeExamPeriodKey: periodKey,
        activeExamCode: examCode,
        activeExamYear: examYear,
        activeExamSemester: semester
      };
      writeDb(db);
      return {
        students: db.students,
        settings: db.settings,
        seating: deriveSeatingWithStudents(db.seating, db.students),
        examArchives: db.examArchives
      };
    }

    case 'saveExamRooms': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const assignments = Array.isArray(payload.assignments) ? payload.assignments : [];
      const seatingConfigs = Array.isArray(payload.seatingConfigs) ? payload.seatingConfigs : [];
      const activeKey = String(payload.periodKey || db.settings.activeExamPeriodKey || '').trim();
      const assignMap = new Map(assignments.filter(a => a && a.id).map(a => [String(a.id), a]));

      db.students.forEach(s => {
        if ((s.status || 'Aktif') === 'Nonaktif') {
          s.ruang = '';
          s.noKursi = '';
          s.updatedAt = now;
          return;
        }
        const upd = assignMap.get(s.id);
        if (upd) {
          s.ruang = String(upd.ruang || '').trim();
          s.noKursi = String(upd.noKursi || '').trim();
          s.sesi = String(upd.sesi || s.sesi || '1').trim();
          s.updatedAt = now;
        }
      });

      if (seatingConfigs.length > 0) {
        let nextList = payload.replaceSeating === true ? [] : [...db.seating];
        seatingConfigs.forEach(cfg => {
          if (!cfg || !cfg.ruang) return;
          const ruang = String(cfg.ruang).trim();
          const idx = nextList.findIndex(d => d.ruang === ruang);
          const entry = {
            ruang,
            namaRuang: String(cfg.namaRuang || ruang),
            rows: Math.max(2, Number(cfg.rows || 5)),
            cols: Math.max(2, Number(cfg.cols || 4)),
            layoutType: String(cfg.layoutType || 'regular'),
            deskGap: String(cfg.deskGap || 'single'),
            updatedAt: now
          };
          if (idx === -1) nextList.push(entry);
          else nextList[idx] = entry;
        });
        db.seating = nextList;
      }

      if (activeKey && Array.isArray(db.examArchives)) {
        const arch = db.examArchives.find(a => a.periodKey === activeKey);
        if (arch) {
          const stMap = new Map(db.students.map(s => [s.id, s]));
          arch.updatedAt = now;
          arch.records.forEach(r => {
            const st = stMap.get(r.studentId);
            if (st) {
              r.ruang = st.ruang || '';
              r.noKursi = st.noKursi || '';
              r.sesi = st.sesi || r.sesi || '1';
            }
          });
        }
      }

      writeDb(db);
      return {
        students: db.students,
        seating: deriveSeatingWithStudents(db.seating, db.students),
        examArchives: db.examArchives || []
      };
    }

    case 'saveRules': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      db.rules = (payload.rules || [])
        .filter(r => String(r.isi || '').trim() !== '')
        .map((r, idx) => ({
          id: r.id || uid('rule'),
          urutan: idx + 1,
          isi: String(r.isi).trim(),
          aktif: r.aktif !== false,
          updatedAt: now
        }));
      writeDb(db);
      return db.rules;
    }

    case 'saveSeating': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const ruang = String(payload.ruang || '').trim();
      if (!ruang) throw new Error('Nama ruang wajib diisi.');
      const idx = db.seating.findIndex(d => d.ruang === ruang);
      const entry = {
        ruang,
        namaRuang: String(payload.namaRuang || ruang),
        rows: Math.max(2, Number(payload.rows || 5)),
        cols: Math.max(2, Number(payload.cols || 4)),
        layoutType: String(payload.layoutType || 'regular'),
        deskGap: String(payload.deskGap || 'single'),
        updatedAt: now
      };
      if (idx === -1) db.seating.push(entry);
      else db.seating[idx] = entry;

      if (payload.assignments) {
        applyAssignmentsToStudents(db.students, ruang, payload.assignments, now);
      }
      const activeKey = String(db.settings.activeExamPeriodKey || '').trim();
      if (activeKey && Array.isArray(db.examArchives)) {
        const arch = db.examArchives.find(a => a.periodKey === activeKey);
        if (arch) {
          const stMap = new Map(db.students.map(s => [s.id, s]));
          arch.updatedAt = now;
          arch.records.forEach(r => {
            const st = stMap.get(r.studentId);
            if (st) {
              r.ruang = st.ruang || '';
              r.noKursi = st.noKursi || '';
            }
          });
        }
      }
      writeDb(db);
      return {
        seating: deriveSeatingWithStudents(db.seating, db.students),
        students: db.students
      };
    }

    case 'importSeatingBatch': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const incoming = Array.isArray(payload.items) ? payload.items : [];
      let list = payload.mode === 'replace' ? [] : [...db.seating];
      incoming.forEach(item => {
        if (!item || !item.ruang) return;
        const ruang = String(item.ruang).trim();
        const idx = list.findIndex(d => d.ruang === ruang);
        const entry = {
          ruang,
          namaRuang: String(item.namaRuang || ruang),
          rows: Math.max(2, Number(item.rows || 5)),
          cols: Math.max(2, Number(item.cols || 4)),
          layoutType: String(item.layoutType || 'regular'),
          deskGap: String(item.deskGap || 'single'),
          updatedAt: now
        };
        if (idx === -1) list.push(entry);
        else list[idx] = entry;

        if (item.assignments) {
          applyAssignmentsToStudents(db.students, ruang, item.assignments, now);
        }
      });
      db.seating = list;
      const activeKey = String(db.settings.activeExamPeriodKey || '').trim();
      if (activeKey && Array.isArray(db.examArchives)) {
        const arch = db.examArchives.find(a => a.periodKey === activeKey);
        if (arch) {
          const stMap = new Map(db.students.map(s => [s.id, s]));
          arch.updatedAt = now;
          arch.records.forEach(r => {
            const st = stMap.get(r.studentId);
            if (st) {
              r.ruang = st.ruang || '';
              r.noKursi = st.noKursi || '';
            }
          });
        }
      }
      writeDb(db);
      return {
        seating: deriveSeatingWithStudents(db.seating, db.students),
        students: db.students
      };
    }

    case 'saveSchedule': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const id = payload.id || uid('jdw');
      const entry = { ...payload, id, updatedAt: now };
      const idx = db.schedules.findIndex(s => s.id === id);
      if (idx === -1) db.schedules.push(entry);
      else db.schedules[idx] = entry;
      writeDb(db);
      return db.schedules;
    }

    case 'importSchedules': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const incoming = Array.isArray(payload.items) ? payload.items : [];
      let list = payload.mode === 'replace' ? [] : [...db.schedules];
      incoming.forEach(item => {
        if (!item || !item.mataPelajaran) return;
        const mapel = String(item.mataPelajaran).trim();
        const tanggal = String(item.tanggal || '').trim();
        const sesi = String(item.sesi || '1').trim();
        const tingkat = String(item.tingkat || 'Semua').trim();
        const dupIdx = list.findIndex(s =>
          String(s.mataPelajaran || '').toLowerCase() === mapel.toLowerCase() &&
          String(s.tanggal || '') === tanggal &&
          String(s.sesi || '1') === sesi &&
          String(s.tingkat || 'Semua').toLowerCase() === tingkat.toLowerCase()
        );
        const entry = {
          ...item,
          id: dupIdx !== -1 ? list[dupIdx].id : (item.id || uid('jdw')),
          mataPelajaran: mapel,
          tanggal,
          sesi,
          tingkat,
          updatedAt: now
        };
        if (dupIdx !== -1) list[dupIdx] = entry;
        else list.push(entry);
      });
      db.schedules = list;
      writeDb(db);
      return db.schedules;
    }

    case 'deleteSchedule': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      db.schedules = db.schedules.filter(s => s.id !== payload.id);
      writeDb(db);
      return db.schedules;
    }

    case 'saveSupervisor': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const id = payload.id || uid('pgw');
      const entry = { ...payload, id, updatedAt: now };
      const idx = db.supervisors.findIndex(p => p.id === id);
      if (idx === -1) db.supervisors.push(entry);
      else db.supervisors[idx] = entry;
      writeDb(db);
      return db.supervisors;
    }

    case 'importSupervisors': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const incoming = Array.isArray(payload.items) ? payload.items : [];
      let list = payload.mode === 'replace' ? [] : [...db.supervisors];
      incoming.forEach(item => {
        if (!item || !item.nama) return;
        const idx = list.findIndex(p =>
          (item.kode && p.kode && p.kode.toLowerCase() === item.kode.toLowerCase()) ||
          p.nama.toLowerCase() === item.nama.toLowerCase()
        );
        const entry = { ...item, id: idx !== -1 ? list[idx].id : (item.id || uid('pgw')), updatedAt: now };
        if (idx !== -1) list[idx] = entry;
        else list.push(entry);
      });
      db.supervisors = list;
      writeDb(db);
      return db.supervisors;
    }

    case 'deleteSupervisor': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      db.supervisors = db.supervisors.filter(p => p.id !== payload.id);
      writeDb(db);
      return db.supervisors;
    }

    case 'saveSupervisorSchedule': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const id = payload.id || uid('jpw');
      const entry = { ...payload, pengawas2Id: '', id, updatedAt: now };
      const idx = db.supervisorSchedules.findIndex(j => j.id === id);
      if (idx === -1) db.supervisorSchedules.push(entry);
      else db.supervisorSchedules[idx] = entry;
      writeDb(db);
      return db.supervisorSchedules;
    }

    case 'importSupervisorSchedules': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const incoming = Array.isArray(payload.schedules) ? payload.schedules : [];
      const newSups = Array.isArray(payload.newSupervisors) ? payload.newSupervisors : [];
      newSups.forEach(ns => {
        if (ns && ns.nama && !db.supervisors.some(p => p.id === ns.id || p.nama.toLowerCase() === ns.nama.toLowerCase())) {
          db.supervisors.push({ ...ns, updatedAt: now });
        }
      });
      let list = payload.mode === 'replace' ? [] : [...db.supervisorSchedules];
      incoming.forEach(item => {
        if (!item || !item.ruang) return;
        const ruang = String(item.ruang).trim();
        const tanggal = String(item.tanggal || '').trim();
        const sesi = String(item.sesi || '1').trim();
        const jamMulai = String(item.jamMulai || '').trim();
        const dupIdx = list.findIndex(j =>
          j.ruang === ruang &&
          j.tanggal === tanggal &&
          String(j.sesi || '1') === sesi &&
          String(j.jamMulai || '').trim() === jamMulai
        );
        const entry = {
          ...item,
          id: dupIdx !== -1 ? list[dupIdx].id : (item.id || uid('jpw')),
          ruang,
          tanggal,
          sesi,
          pengawas2Id: '',
          updatedAt: now
        };
        if (dupIdx !== -1) list[dupIdx] = entry;
        else list.push(entry);
      });
      db.supervisorSchedules = list;
      writeDb(db);
      return { supervisors: db.supervisors, supervisorSchedules: db.supervisorSchedules };
    }

    case 'deleteSupervisorSchedule': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      db.supervisorSchedules = db.supervisorSchedules.filter(j => j.id !== payload.id);
      writeDb(db);
      return db.supervisorSchedules;
    }

    case 'saveAttendance': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const id = payload.id || `${payload.ruang}_${payload.jadwalId || 'umum'}_${payload.sesi || '1'}`;
      const entry = { ...payload, id, updatedAt: now };
      const idx = db.attendance.findIndex(a => a.id === id);
      if (idx === -1) db.attendance.push(entry);
      else db.attendance[idx] = entry;
      writeDb(db);
      return db.attendance;
    }

    case 'importAttendanceBatch': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const incoming = Array.isArray(payload.items) ? payload.items : [];
      let list = payload.mode === 'replace' ? [] : [...db.attendance];
      incoming.forEach(item => {
        if (!item || !item.ruang) return;
        const id = item.id || `${item.ruang}_${item.jadwalId || 'umum'}_${item.sesi || '1'}`;
        const entry = { ...item, id, updatedAt: now };
        const idx = list.findIndex(a => a.id === id);
        if (idx === -1) list.push(entry);
        else list[idx] = entry;
      });
      db.attendance = list;
      writeDb(db);
      return db.attendance;
    }

    case 'saveSettings': {
      requireDemoRole(actor, SETTINGS_ROLES);
      const sanitized = {};
      Object.keys(payload || {}).forEach(k => {
        if (!ALLOWED_SETTING_KEYS.includes(k) || payload[k] === undefined || payload[k] === null) return;
        let val = String(payload[k]).trim();
        if (k === 'jenjang') val = normalizeJenjangId(val);
        if (k === 'themeId' && !VALID_THEMES.includes(val)) val = 'ocean-indigo';
        if (k === 'cardBackMode' && !VALID_CARD_BACK_MODES.includes(val)) val = 'rules';
        if (k === 'landingOverlayOpacity') {
          const num = Number(val);
          val = String(Number.isFinite(num) ? Math.min(0.95, Math.max(0.2, num)) : 0.72);
        }
        sanitized[k] = val;
      });
      db.settings = { ...db.settings, ...sanitized };
      writeDb(db);
      return db.settings;
    }

    case 'saveAsset': {
      requireDemoRole(actor, SETTINGS_ROLES);
      const assetKey = String(payload.assetKey || '').trim();
      if (!ALLOWED_ASSET_KEYS.includes(assetKey)) {
        throw new Error(`Asset key tidak valid: ${assetKey}`);
      }
      const cleanUrl = sanitizeImageDataUrl(payload.dataUrl || '', APP_CONFIG.MAX_ASSET_DATA_URL_LENGTH, assetKey);
      db.assets = { ...db.assets, [assetKey]: cleanUrl };
      writeDb(db);
      return db.assets;
    }

    case 'listUsers': {
      requireDemoRole(actor, SUPER_ROLES);
      return publicUsers(db.users);
    }

    case 'saveUser': {
      requireDemoRole(actor, SUPER_ROLES);
      const username = String(payload.username || '').trim().toLowerCase();
      if (!username || !payload.name) throw new Error('Username dan nama lengkap wajib diisi.');
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
        throw new Error('Username harus 3-32 karakter (huruf kecil, angka, titik, underscore, atau strip).');
      }
      const role = VALID_ROLES.includes(payload.role) ? payload.role : 'Operator';
      const active = payload.active !== false;
      const dup = db.users.find(u => u.username.toLowerCase() === username && u.id !== payload.id);
      if (dup) throw new Error(`Username "${username}" sudah terdaftar.`);

      if (payload.id) {
        const idx = db.users.findIndex(u => u.id === payload.id);
        if (idx === -1) throw new Error('Akun tidak ditemukan.');
        if (actor.id === payload.id && !active) {
          throw new Error('Tidak dapat menonaktifkan akun yang sedang Anda gunakan.');
        }
        if (actor.id === payload.id && role !== 'Super Admin') {
          throw new Error('Tidak dapat menurunkan role akun Super Admin yang sedang Anda gunakan.');
        }
        if (payload.password && String(payload.password).length < 8) {
          throw new Error('Password minimal 8 karakter.');
        }
        const shouldRevoke = db.users[idx].role !== role || !active || Boolean(payload.password);
        db.users[idx] = {
          ...db.users[idx],
          username,
          name: String(payload.name).trim(),
          role,
          active,
          password: payload.password ? String(payload.password) : db.users[idx].password
        };
        if (!db.users.some(u => u.role === 'Super Admin' && u.active !== false)) {
          throw new Error('Minimal harus ada 1 akun Super Admin yang aktif.');
        }
        if (shouldRevoke && actor.id !== payload.id) {
          revokeDemoSessions(db, payload.id);
        }
      } else {
        if (!payload.password || String(payload.password).length < 8) {
          throw new Error('Password akun baru minimal 8 karakter.');
        }
        db.users.push({
          id: uid('usr'),
          username,
          name: String(payload.name).trim(),
          role,
          password: String(payload.password),
          active,
          lastLogin: '',
          createdAt: now
        });
      }
      writeDb(db);
      return publicUsers(db.users);
    }

    case 'deleteUser': {
      requireDemoRole(actor, SUPER_ROLES);
      if (actor.id === payload.id) {
        throw new Error('Tidak dapat menghapus akun yang sedang login.');
      }
      const remaining = db.users.filter(u => u.id !== payload.id);
      if (remaining.length === 0) throw new Error('Minimal harus tersisa 1 akun.');
      if (!remaining.some(u => u.role === 'Super Admin' && u.active !== false)) {
        throw new Error('Minimal harus ada 1 akun Super Admin yang aktif.');
      }
      db.users = remaining;
      revokeDemoSessions(db, payload.id);
      writeDb(db);
      return publicUsers(db.users);
    }

    case 'changeMyPassword': {
      const idx = db.users.findIndex(u => u.id === actor.id);
      if (idx === -1 || db.users[idx].password !== payload.currentPassword) {
        throw new Error('Password lama tidak sesuai.');
      }
      if (!payload.newPassword || String(payload.newPassword).length < 8) {
        throw new Error('Password baru minimal 8 karakter.');
      }
      db.users[idx].password = String(payload.newPassword);
      revokeDemoSessions(db, actor.id, token);
      writeDb(db);
      return { ok: true };
    }

    case 'syncDatabaseViews': {
      requireDemoRole(actor, WRITE_DATA_ROLES);
      const rombelSet = new Set();
      const roomSet = new Set();
      db.students.forEach(s => {
        const k = String(s.kelas || '').trim();
        const r = String(s.ruang || '').trim();
        if (k) rombelSet.add(k);
        if (r) roomSet.add(r);
      });
      return {
        ok: true,
        studentCount: db.students.length,
        rombelCount: rombelSet.size,
        roomCount: roomSet.size
      };
    }

    default:
      throw new Error(`Aksi demo tidak dikenali: ${action}`);
  }
}
