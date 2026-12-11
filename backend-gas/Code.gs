/**
 * ============================================================================
 * SiapUjian — Backend Tunggal Google Apps Script (Code.gs) v2.1
 * ============================================================================
 * Arsitektur v2.1:
 * 1. Single Source of Truth (SSOT) Siswa: Seluruh penempatan ruang & kursi
 *    (noPeserta, ruang, noKursi, sesi) tersimpan terpusat di sheet Students.
 * 2. Fokus Jenjang Resmi: SD/MI, SMP/MTs, dan SLTA (SMA/MA & SMK/MAK).
 * 3. Keamanan Berlapis:
 *    - Role-Based Access Control (RBAC) tegas di sisi server (Super Admin, Admin, Operator, Panitia)
 *    - Iterated Salted SHA-256 Password Hashing (v2$2500$) + Constant-Time Compare + Auto-Migrate
 *    - Login Rate Limiting (proteksi brute-force via CacheService)
 *    - Pencabutan sesi otomatis (Session Revocation) saat ganti password / nonaktif / ubah role
 *    - Validasi whitelist pengaturan & sanitasi ketat Data URL gambar (anti Stored XSS)
 */

/* ============================================================================
 * 1. KONFIGURASI GLOBAL & SKEMA SHEET
 * ========================================================================== */

const APP_CONFIG = {
  APP_NAME: 'SiapUjian',
  VERSION: '2.1.0',
  SPREADSHEET_ID: '',
  SESSION_TTL_HOURS: 24,
  ASSET_CHUNK_SIZE: 40000, // Aman di bawah batas 50.000 karakter per sel Google Sheets
  MAX_STUDENT_PHOTO_LENGTH: 38000,
  MAX_ASSET_LENGTH: 900000,
  PASSWORD_ITERATIONS: 2500,
  LOGIN_MAX_ATTEMPTS: 5,
  LOGIN_WINDOW_SECONDS: 600,
  SHEETS: {
    SETTINGS: 'Settings',
    ASSETS: 'Assets',
    USERS: 'Users',
    SESSIONS: 'Sessions',
    STUDENTS: 'Students',
    SISWA_PER_ROMBEL: 'SiswaPerRombel',
    SEBARAN_RUANG: 'SebaranRuang',
    RULES: 'TataTertib',
    SEATING: 'DenahRuang',
    SCHEDULES: 'JadwalUjian',
    SUPERVISORS: 'Pengawas',
    SUPERVISOR_SCHEDULES: 'JadwalPengawas',
    ATTENDANCE: 'DaftarHadir',
    EXAM_ARCHIVE: 'ArsipUjian'
  }
};

const VALID_ROLES = ['Super Admin', 'Admin', 'Operator', 'Panitia'];
const VALID_JENJANG = ['SD', 'SMP', 'SMA', 'SMK'];
const VALID_THEMES = ['ocean-indigo', 'emerald-teal', 'royal-sunset'];
const VALID_CARD_BACK_MODES = ['rules', 'schedule', 'both'];

const ALLOWED_SETTING_KEYS = [
  'jenjang', 'namaInstansi', 'namaSekolah', 'npsn', 'alamat', 'kota',
  'telepon', 'email', 'website', 'namaUjian', 'tahunAjaran', 'tanggalCetak',
  'kepalaSekolah', 'nipKepala', 'jabatanPenandatangan', 'judulKartu',
  'themeId', 'landingOverlayOpacity', 'landingHeadline', 'landingSubtitle',
  'showQrOnCard', 'showPhotoOnCard', 'cardBackMode',
  'activeExamPeriodKey', 'activeExamCode', 'activeExamYear', 'activeExamSemester'
];

const SHEET_HEADERS = {
  Settings: ['key', 'value', 'updatedAt'],
  Assets: ['assetKey', 'chunkIndex', 'totalChunks', 'mimeType', 'data', 'updatedAt'],
  Users: ['id', 'username', 'name', 'role', 'passwordSalt', 'passwordHash', 'active', 'lastLogin', 'createdAt'],
  Sessions: ['token', 'userId', 'username', 'name', 'role', 'expiresAt', 'createdAt'],
  Students: [
    'id', 'noPeserta', 'nis', 'nisn', 'nama', 'jk', 'tempatLahir', 'tanggalLahir',
    'jenjang', 'tingkat', 'kelas', 'jurusan', 'ruang', 'noKursi', 'sesi',
    'status', 'foto', 'updatedAt', 'noUrutDapodik'
  ],
  SiswaPerRombel: [
    'no', 'kelas', 'tingkat', 'jurusan', 'noPeserta', 'nisn', 'nis',
    'nama', 'jk', 'ruang', 'noKursi', 'sesi', 'status'
  ],
  SebaranRuang: [
    'ruang', 'noKursi', 'kelas', 'noPeserta', 'nisn', 'nama', 'sesi'
  ],
  TataTertib: ['id', 'urutan', 'isi', 'aktif', 'updatedAt'],
  DenahRuang: ['ruang', 'namaRuang', 'rows', 'cols', 'layoutType', 'deskGap', 'updatedAt'],
  JadwalUjian: ['id', 'hari', 'tanggal', 'jamMulai', 'jamSelesai', 'sesi', 'mataPelajaran', 'tingkat', 'jurusan', 'keterangan', 'updatedAt'],
  Pengawas: ['id', 'kode', 'nama', 'nip', 'jabatan', 'noHp', 'updatedAt'],
  JadwalPengawas: ['id', 'tanggal', 'jamMulai', 'jamSelesai', 'sesi', 'ruang', 'mataPelajaran', 'pengawas1Id', 'pengawas2Id', 'catatan', 'updatedAt'],
  DaftarHadir: ['id', 'tanggal', 'sesi', 'ruang', 'jadwalId', 'mataPelajaran', 'recordsJson', 'beritaAcara', 'pengawasNama', 'updatedAt'],
  ArsipUjian: ['periodKey', 'examCode', 'examYear', 'semester', 'sortMode', 'classOrder', 'startNumber', 'studentId', 'nisn', 'nama', 'kelas', 'noPeserta', 'ruang', 'noKursi', 'sesi', 'updatedAt']
};

/* ============================================================================
 * 2. UTILITAS DATABASE SPREADSHEET & SETUP AWAL
 * ========================================================================== */

function getSpreadsheet_() {
  if (APP_CONFIG.SPREADSHEET_ID) {
    return SpreadsheetApp.openById(APP_CONFIG.SPREADSHEET_ID);
  }

  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }

  const props = PropertiesService.getScriptProperties();
  let storedId = props.getProperty('AUTO_SPREADSHEET_ID');
  if (storedId) {
    try {
      return SpreadsheetApp.openById(storedId);
    } catch (err) {
      storedId = '';
    }
  }

  const created = SpreadsheetApp.create('Database - SiapUjian');
  props.setProperty('AUTO_SPREADSHEET_ID', created.getId());
  return created;
}

const FILTERED_SHEETS = {
  Students: true,
  SiswaPerRombel: true,
  SebaranRuang: true
};

function ensureSheetFilter_(sheet, sheetName, headersLength, dataRowCount) {
  if (!FILTERED_SHEETS[sheetName] || !headersLength) return;
  try {
    const existingFilter = sheet.getFilter();
    if (existingFilter) {
      existingFilter.remove();
    }
    const totalRows = Math.max(1, Number(dataRowCount || 0) + 1);
    sheet.getRange(1, 1, totalRows, headersLength).createFilter();
  } catch (err) {
    // Abaikan jika filter Google Sheets tidak dapat dipasang pada konteks ini
  }
}

function getOrCreateSheet_(sheetName) {
  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(sheetName);
  const headers = SHEET_HEADERS[sheetName];

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  if (headers && sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#1e3a8a')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.getRange(2, 1, Math.max(sheet.getMaxRows() - 1, 100), headers.length).setNumberFormat('@');
    ensureSheetFilter_(sheet, sheetName, headers.length, 0);
  } else if (headers && sheet.getLastRow() >= 1) {
    const existingHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    const missingHeaders = headers.filter(h => existingHeaders.indexOf(h) === -1);
    if (missingHeaders.length > 0) {
      sheet.getRange(1, existingHeaders.length + 1, 1, missingHeaders.length)
        .setValues([missingHeaders])
        .setFontWeight('bold')
        .setBackground('#1e3a8a')
        .setFontColor('#ffffff');
    }
  }

  return sheet;
}

function readSheetObjects_(sheetName) {
  const sheet = getOrCreateSheet_(sheetName);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  const expectedHeaders = SHEET_HEADERS[sheetName] || [];
  if (lastRow < 2 || lastCol < 1) return [];

  const actualHeaders = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();

  return values
    .filter(row => row.some(cell => cell !== ''))
    .map(row => {
      const rawMap = {};
      actualHeaders.forEach((h, idx) => {
        if (h) rawMap[h] = row[idx] !== undefined ? row[idx] : '';
      });
      const obj = {};
      expectedHeaders.forEach(h => {
        obj[h] = rawMap[h] !== undefined ? rawMap[h] : '';
      });
      return obj;
    });
}

function writeSheetObjects_(sheetName, objects) {
  const sheet = getOrCreateSheet_(sheetName);
  const headers = SHEET_HEADERS[sheetName];
  const existingLastRow = sheet.getLastRow();
  const existingLastCol = Math.max(sheet.getLastColumn(), headers.length);

  if (FILTERED_SHEETS[sheetName]) {
    try {
      const activeFilter = sheet.getFilter();
      if (activeFilter) activeFilter.remove();
    } catch (err) {}
  }

  // Pastikan baris header selaras dengan skema terbaru
  sheet.getRange(1, 1, 1, existingLastCol).clearContent();
  sheet.getRange(1, 1, 1, headers.length)
    .setValues([headers])
    .setFontWeight('bold')
    .setBackground('#1e3a8a')
    .setFontColor('#ffffff');

  if (existingLastRow > 1) {
    sheet.getRange(2, 1, existingLastRow - 1, existingLastCol).clearContent();
  }

  if (!objects || objects.length === 0) {
    ensureSheetFilter_(sheet, sheetName, headers.length, 0);
    return;
  }

  const rows = objects.map(obj => headers.map(h => {
    const val = obj[h];
    if (val === undefined || val === null) return '';
    return String(val);
  }));

  const targetRange = sheet.getRange(2, 1, rows.length, headers.length);
  targetRange.setNumberFormat('@');
  targetRange.setValues(rows);
  ensureSheetFilter_(sheet, sheetName, headers.length, rows.length);
}

function nowIso_() {
  return new Date().toISOString();
}

function generateId_(prefix) {
  const shortUuid = Utilities.getUuid().split('-')[0];
  return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + shortUuid;
}

function sanitizeImageDataUrl_(value, maxLength, label) {
  const clean = String(value || '').trim();
  if (!clean) return '';
  if (clean.length > maxLength) {
    throw new Error((label || 'Gambar') + ' melebihi batas ukuran penyimpanan (' + Math.round(maxLength / 1024) + ' KB). Gunakan fitur Crop terlebih dahulu.');
  }
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(clean.replace(/\s+/g, ''))) {
    throw new Error('Format ' + (label || 'gambar') + ' tidak valid. Hanya gambar PNG, JPEG, atau WebP hasil crop yang diizinkan.');
  }
  return clean.replace(/\s+/g, '');
}

/**
 * Jalankan fungsi ini satu kali dari editor Apps Script (atau otomatis saat pertama kali diakses)
 * untuk membuat seluruh tab sheet, header, akun default, dan data awal.
 */
function setupDatabase() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    Object.keys(SHEET_HEADERS).forEach(name => getOrCreateSheet_(name));

    const users = readSheetObjects_(APP_CONFIG.SHEETS.USERS);
    if (users.length === 0) {
      const adminSalt = Utilities.getUuid();
      const opSalt = Utilities.getUuid();
      writeSheetObjects_(APP_CONFIG.SHEETS.USERS, [
        {
          id: 'usr_admin_1',
          username: 'admin',
          name: 'Administrator Utama',
          role: 'Super Admin',
          passwordSalt: adminSalt,
          passwordHash: hashPassword_('admin123', adminSalt),
          active: 'true',
          lastLogin: '',
          createdAt: nowIso_()
        },
        {
          id: 'usr_op_1',
          username: 'operator',
          name: 'Operator Panitia Ujian',
          role: 'Operator',
          passwordSalt: opSalt,
          passwordHash: hashPassword_('operator123', opSalt),
          active: 'true',
          lastLogin: '',
          createdAt: nowIso_()
        }
      ]);
    }

    const settings = readSheetObjects_(APP_CONFIG.SHEETS.SETTINGS);
    if (settings.length === 0) {
      saveSettingsMap_(getDefaultSettingsObject_());
    }

    const rules = readSheetObjects_(APP_CONFIG.SHEETS.RULES);
    if (rules.length === 0) {
      const defaultRules = [
        'Peserta ujian wajib hadir di ruang ujian paling lambat 15 menit sebelum ujian dimulai.',
        'Peserta wajib membawa dan menunjukkan Kartu Tanda Peserta Ujian yang sah selama ujian berlangsung.',
        'Peserta menempati tempat duduk sesuai dengan nomor peserta dan denah yang telah ditentukan panitia.',
        'Dilarang membawa alat komunikasi (HP/smartwatch), catatan, atau perangkat elektronik yang tidak diizinkan ke dalam ruang ujian.',
        'Peserta dilarang bekerja sama, menyontek, atau mengganggu ketertiban selama pelaksanaan ujian.',
        'Peserta yang telah selesai mengerjakan sebelum waktu berakhir harap tetap tenang hingga diizinkan keluar oleh pengawas.'
      ].map((isi, idx) => ({
        id: 'rule_' + (idx + 1),
        urutan: String(idx + 1),
        isi: isi,
        aktif: 'true',
        updatedAt: nowIso_()
      }));
      writeSheetObjects_(APP_CONFIG.SHEETS.RULES, defaultRules);
    }

    const schedules = readSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES);
    if (schedules.length === 0) {
      const subjectSlots = [
        ['Senin', '2026-12-07', '07:30', '09:30', '1', 'Bahasa Indonesia'],
        ['Senin', '2026-12-07', '10:00', '11:30', '2', 'Pendidikan Pancasila'],
        ['Senin', '2026-12-07', '12:30', '14:00', '3', 'PAIBP'],
        ['Selasa', '2026-12-08', '07:30', '09:30', '1', 'Matematika'],
        ['Selasa', '2026-12-08', '10:00', '12:00', '2', 'Bahasa Inggris'],
        ['Selasa', '2026-12-08', '12:30', '14:00', '3', 'PJOK'],
        ['Rabu', '2026-12-09', '07:30', '09:30', '1', 'Fisika'],
        ['Rabu', '2026-12-09', '10:00', '12:00', '2', 'Kimia'],
        ['Rabu', '2026-12-09', '12:30', '14:00', '3', 'Biologi'],
        ['Kamis', '2026-12-10', '07:30', '09:30', '1', 'Ekonomi'],
        ['Kamis', '2026-12-10', '10:00', '12:00', '2', 'Sosiologi'],
        ['Kamis', '2026-12-10', '12:30', '14:00', '3', 'Geografi'],
        ['Jumat', '2026-12-11', '07:30', '09:00', '1', 'Sejarah'],
        ['Jumat', '2026-12-11', '09:30', '11:00', '2', 'Sejarah Tingkat Lanjut'],
        ['Sabtu', '2026-12-12', '07:30', '09:00', '1', 'TIK'],
        ['Sabtu', '2026-12-12', '09:30', '11:00', '2', 'Seni Rupa'],
        ['Sabtu', '2026-12-12', '11:30', '13:00', '3', 'Prakarya']
      ];
      const ts = nowIso_();
      writeSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES, subjectSlots.map((slot, idx) => ({
        id: 'jdw_' + (idx + 1),
        hari: slot[0],
        tanggal: slot[1],
        jamMulai: slot[2],
        jamSelesai: slot[3],
        sesi: slot[4],
        mataPelajaran: slot[5],
        tingkat: 'Semua',
        jurusan: 'Semua',
        keterangan: 'Semua Ruang',
        updatedAt: ts
      })));
    }

    syncSpreadsheetViews_();

    return {
      ok: true,
      spreadsheetUrl: getSpreadsheet_().getUrl(),
      spreadsheetId: getSpreadsheet_().getId()
    };
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 3. AUTENTIKASI, RBAC, RATE-LIMITING & KELOLA AKUN
 * ========================================================================== */

function bytesToHex_(bytes) {
  return bytes
    .map(b => {
      const val = b < 0 ? b + 256 : b;
      return ('0' + val.toString(16)).slice(-2);
    })
    .join('');
}

function hashPasswordLegacy_(password, salt) {
  const raw = String(salt || '') + ':' + String(password || '');
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return bytesToHex_(bytes);
}

function hashPasswordIterated_(password, salt, iterations) {
  const rounds = Math.max(100, Number(iterations) || APP_CONFIG.PASSWORD_ITERATIONS);
  const base = String(salt || '') + ':' + String(password || '');
  let digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, base, Utilities.Charset.UTF_8);
  for (let i = 1; i < rounds; i++) {
    digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytesToHex_(digest) + ':' + salt, Utilities.Charset.UTF_8);
  }
  return 'v2$' + rounds + '$' + bytesToHex_(digest);
}

function hashPassword_(password, salt) {
  return hashPasswordIterated_(password, salt, APP_CONFIG.PASSWORD_ITERATIONS);
}

function constantTimeEqual_(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function verifyPassword_(password, salt, storedHash) {
  const stored = String(storedHash || '');
  if (stored.indexOf('v2$') === 0) {
    const parts = stored.split('$');
    const rounds = Number(parts[1]) || APP_CONFIG.PASSWORD_ITERATIONS;
    const computed = hashPasswordIterated_(password, salt, rounds);
    return { valid: constantTimeEqual_(computed, stored), needsUpgrade: false };
  }
  const legacy = hashPasswordLegacy_(password, salt);
  return { valid: constantTimeEqual_(legacy, stored), needsUpgrade: true };
}

function checkLoginRateLimit_(username) {
  try {
    const cache = CacheService.getScriptCache();
    const key = 'login_fail_' + username;
    const count = Number(cache.get(key) || 0);
    if (count >= APP_CONFIG.LOGIN_MAX_ATTEMPTS) {
      throw new Error('Terlalu banyak percobaan login gagal. Silakan tunggu 10 menit lalu coba kembali.');
    }
  } catch (err) {
    if (err && String(err.message).indexOf('Terlalu banyak') === 0) throw err;
  }
}

function recordLoginFailure_(username) {
  try {
    const cache = CacheService.getScriptCache();
    const key = 'login_fail_' + username;
    const next = Number(cache.get(key) || 0) + 1;
    cache.put(key, String(next), APP_CONFIG.LOGIN_WINDOW_SECONDS);
  } catch (err) {}
}

function clearLoginFailures_(username) {
  try {
    CacheService.getScriptCache().remove('login_fail_' + username);
  } catch (err) {}
}

function revokeUserSessions_(userId, keepToken) {
  const sessions = readSheetObjects_(APP_CONFIG.SHEETS.SESSIONS).filter(s => {
    if (s.userId !== userId) return true;
    if (keepToken && s.token === keepToken) return true;
    return false;
  });
  writeSheetObjects_(APP_CONFIG.SHEETS.SESSIONS, sessions);
}

function login_(payload) {
  const username = String((payload && payload.username) || '').trim().toLowerCase();
  const password = String((payload && payload.password) || '');

  if (!username || !password) {
    throw new Error('Username dan password wajib diisi.');
  }

  checkLoginRateLimit_(username);

  if (readSheetObjects_(APP_CONFIG.SHEETS.USERS).length === 0) {
    setupDatabase();
  }

  const users = readSheetObjects_(APP_CONFIG.SHEETS.USERS);
  const idx = users.findIndex(u => String(u.username || '').trim().toLowerCase() === username);
  if (idx === -1) {
    recordLoginFailure_(username);
    throw new Error('Username atau password tidak sesuai.');
  }

  const user = users[idx];
  if (String(user.active).toLowerCase() === 'false') {
    throw new Error('Akun ini sedang dinonaktifkan. Hubungi Administrator.');
  }

  const check = verifyPassword_(password, user.passwordSalt, user.passwordHash);
  if (!check.valid) {
    recordLoginFailure_(username);
    throw new Error('Username atau password tidak sesuai.');
  }

  clearLoginFailures_(username);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    users[idx].lastLogin = nowIso_();
    if (check.needsUpgrade) {
      const newSalt = Utilities.getUuid();
      users[idx].passwordSalt = newSalt;
      users[idx].passwordHash = hashPassword_(password, newSalt);
    }
    writeSheetObjects_(APP_CONFIG.SHEETS.USERS, users);

    const now = Date.now();
    const ttlMs = APP_CONFIG.SESSION_TTL_HOURS * 60 * 60 * 1000;
    const token = Utilities.getUuid() + '-' + Utilities.getUuid();
    const sessions = readSheetObjects_(APP_CONFIG.SHEETS.SESSIONS)
      .filter(s => Number(s.expiresAt) > now);

    sessions.push({
      token: token,
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      expiresAt: String(now + ttlMs),
      createdAt: nowIso_()
    });

    writeSheetObjects_(APP_CONFIG.SHEETS.SESSIONS, sessions);

    return {
      token: token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role
      }
    };
  } finally {
    lock.releaseLock();
  }
}

function logout_(token) {
  if (!token) return { ok: true };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sessions = readSheetObjects_(APP_CONFIG.SHEETS.SESSIONS)
      .filter(s => s.token !== token);
    writeSheetObjects_(APP_CONFIG.SHEETS.SESSIONS, sessions);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function requireAuth_(token) {
  if (!token) {
    throw new Error('UNAUTHORIZED: Sesi tidak ditemukan. Silakan login kembali.');
  }
  const now = Date.now();
  const sessions = readSheetObjects_(APP_CONFIG.SHEETS.SESSIONS);
  const session = sessions.find(s => constantTimeEqual_(s.token, token) && Number(s.expiresAt) > now);
  if (!session) {
    throw new Error('UNAUTHORIZED: Sesi berakhir atau tidak valid. Silakan login kembali.');
  }

  // Verifikasi akun masih aktif & baca role terbaru langsung dari sheet Users
  const users = readSheetObjects_(APP_CONFIG.SHEETS.USERS);
  const liveUser = users.find(u => u.id === session.userId);
  if (!liveUser || String(liveUser.active).toLowerCase() === 'false') {
    throw new Error('UNAUTHORIZED: Akun tidak aktif atau telah dihapus.');
  }

  return {
    id: liveUser.id,
    username: liveUser.username,
    name: liveUser.name,
    role: VALID_ROLES.indexOf(liveUser.role) !== -1 ? liveUser.role : 'Panitia'
  };
}

function requireRole_(actor, allowedRoles) {
  if (!actor || allowedRoles.indexOf(actor.role) === -1) {
    throw new Error('FORBIDDEN: Peran akun Anda (' + (actor ? actor.role : 'Tamu') + ') tidak memiliki izin untuk aksi ini.');
  }
}

function listUsers_() {
  return readSheetObjects_(APP_CONFIG.SHEETS.USERS).map(u => ({
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    active: String(u.active).toLowerCase() !== 'false',
    lastLogin: u.lastLogin,
    createdAt: u.createdAt
  }));
}

function saveUser_(payload, actor) {
  requireRole_(actor, ['Super Admin']);

  const id = String((payload && payload.id) || '').trim();
  const username = String((payload && payload.username) || '').trim().toLowerCase();
  const name = String((payload && payload.name) || '').trim();
  const requestedRole = String((payload && payload.role) || 'Operator').trim();
  const role = VALID_ROLES.indexOf(requestedRole) !== -1 ? requestedRole : 'Operator';
  const password = String((payload && payload.password) || '');
  const active = payload && payload.active !== undefined ? Boolean(payload.active) : true;

  if (!username || !name) {
    throw new Error('Username dan nama lengkap wajib diisi.');
  }
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new Error('Username harus 3-32 karakter (huruf kecil, angka, titik, underscore, atau strip).');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const users = readSheetObjects_(APP_CONFIG.SHEETS.USERS);
    const duplicate = users.find(u => u.username.toLowerCase() === username && u.id !== id);
    if (duplicate) {
      throw new Error('Username "' + username + '" sudah digunakan.');
    }

    let shouldRevokeSessions = false;

    if (id) {
      const idx = users.findIndex(u => u.id === id);
      if (idx === -1) throw new Error('Akun tidak ditemukan.');

      if (actor && actor.id === id && !active) {
        throw new Error('Tidak dapat menonaktifkan akun yang sedang Anda gunakan.');
      }
      if (actor && actor.id === id && role !== 'Super Admin') {
        throw new Error('Tidak dapat menurunkan role akun Super Admin yang sedang Anda gunakan.');
      }

      if (users[idx].role !== role || !active || Boolean(password)) {
        shouldRevokeSessions = true;
      }

      users[idx].username = username;
      users[idx].name = name;
      users[idx].role = role;
      users[idx].active = active ? 'true' : 'false';

      if (password) {
        if (password.length < 8) throw new Error('Password minimal 8 karakter.');
        const salt = Utilities.getUuid();
        users[idx].passwordSalt = salt;
        users[idx].passwordHash = hashPassword_(password, salt);
      }

      const activeSuperAdmins = users.filter(u => u.role === 'Super Admin' && String(u.active).toLowerCase() !== 'false');
      if (activeSuperAdmins.length === 0) {
        throw new Error('Minimal harus ada 1 akun Super Admin yang aktif.');
      }
    } else {
      if (!password || password.length < 8) {
        throw new Error('Password akun baru minimal 8 karakter.');
      }
      const salt = Utilities.getUuid();
      users.push({
        id: generateId_('usr'),
        username: username,
        name: name,
        role: role,
        passwordSalt: salt,
        passwordHash: hashPassword_(password, salt),
        active: active ? 'true' : 'false',
        lastLogin: '',
        createdAt: nowIso_()
      });
    }

    writeSheetObjects_(APP_CONFIG.SHEETS.USERS, users);
    if (id && shouldRevokeSessions && (!actor || actor.id !== id)) {
      revokeUserSessions_(id);
    }
    return listUsers_();
  } finally {
    lock.releaseLock();
  }
}

function deleteUser_(payload, actor) {
  requireRole_(actor, ['Super Admin']);

  const id = String((payload && payload.id) || '').trim();
  if (!id) throw new Error('ID akun wajib diisi.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const users = readSheetObjects_(APP_CONFIG.SHEETS.USERS);
    if (actor && actor.id === id) {
      throw new Error('Tidak dapat menghapus akun yang sedang login.');
    }
    const remaining = users.filter(u => u.id !== id);
    if (remaining.length === 0) {
      throw new Error('Minimal harus tersisa satu akun pengguna.');
    }
    const activeAdmins = remaining.filter(u => u.role === 'Super Admin' && String(u.active).toLowerCase() !== 'false');
    if (activeAdmins.length === 0) {
      throw new Error('Minimal harus ada 1 akun Super Admin yang aktif.');
    }
    writeSheetObjects_(APP_CONFIG.SHEETS.USERS, remaining);
    revokeUserSessions_(id);
    return listUsers_();
  } finally {
    lock.releaseLock();
  }
}

function changeMyPassword_(payload, actor, currentToken) {
  const currentPassword = String((payload && payload.currentPassword) || '');
  const newPassword = String((payload && payload.newPassword) || '');

  if (!currentPassword || !newPassword) {
    throw new Error('Password lama dan password baru wajib diisi.');
  }
  if (newPassword.length < 8) {
    throw new Error('Password baru minimal 8 karakter.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const users = readSheetObjects_(APP_CONFIG.SHEETS.USERS);
    const idx = users.findIndex(u => u.id === actor.id);
    if (idx === -1) throw new Error('Akun tidak ditemukan.');

    const check = verifyPassword_(currentPassword, users[idx].passwordSalt, users[idx].passwordHash);
    if (!check.valid) {
      throw new Error('Password lama tidak sesuai.');
    }

    const salt = Utilities.getUuid();
    users[idx].passwordSalt = salt;
    users[idx].passwordHash = hashPassword_(newPassword, salt);
    writeSheetObjects_(APP_CONFIG.SHEETS.USERS, users);
    revokeUserSessions_(actor.id, currentToken);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 4. KELOLA DATA SISWA / PESERTA UJIAN (SINGLE SOURCE OF TRUTH DARI SPREADSHEET)
 * ========================================================================== */

function listStudents_() {
  const rawRows = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);
  if (rawRows.length === 0) return [];

  let defaultJenjang = '';
  let needsIdBackfill = false;

  const normalized = rawRows
    .filter(function (row) {
      return Boolean(
        String(row.nama || '').trim() ||
        String(row.nisn || '').trim() ||
        String(row.id || '').trim()
      );
    })
    .map(function (row) {
      let id = String(row.id || '').trim();
      if (!id) {
        id = generateId_('std');
        needsIdBackfill = true;
      }
      if (!row.jenjang && !defaultJenjang) {
        defaultJenjang = normalizeJenjangGas_(getSettingsMap_().jenjang || 'SMA');
      }
      const jkRaw = String(row.jk || '').trim().toUpperCase();
      const jk = (jkRaw === 'P' || jkRaw.indexOf('PEREMPUAN') === 0 || jkRaw === 'PR') ? 'P' : 'L';
      const statusRaw = String(row.status || '').trim();
      const status = ['Aktif', 'Susulan', 'Nonaktif'].indexOf(statusRaw) !== -1 ? statusRaw : 'Aktif';
      const jenjang = row.jenjang ? normalizeJenjangGas_(row.jenjang) : defaultJenjang;
      const sesi = String(row.sesi || '').trim() || '1';
      const nama = String(row.nama || '').trim().replace(/\s+/g, ' ').toUpperCase();
      const nisn = String(row.nisn || '').trim();
      const kelas = normalizeRombelGas_(row.kelas);

      return {
        id: id,
        noUrutDapodik: String(row.noUrutDapodik || '').trim(),
        noPeserta: String(row.noPeserta || '').trim(),
        nis: String(row.nis || '').trim(),
        nisn: nisn,
        nama: nama,
        jk: jk,
        tempatLahir: String(row.tempatLahir || '').trim(),
        tanggalLahir: String(row.tanggalLahir || '').trim(),
        jenjang: jenjang,
        tingkat: String(row.tingkat || '').trim(),
        kelas: kelas,
        jurusan: String(row.jurusan || '').trim(),
        ruang: String(row.ruang || '').trim(),
        noKursi: String(row.noKursi || '').trim(),
        sesi: sesi,
        status: status,
        foto: String(row.foto || ''),
        updatedAt: String(row.updatedAt || '').trim() || nowIso_()
      };
    });

  // Jika ada baris yang diisi manual langsung di Google Spreadsheet tanpa kolom ID,
  // lengkapi ID permanennya agar penomoran, ruang, dan denah tetap sinkron.
  if (needsIdBackfill && normalized.length > 0) {
    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(10000);
      writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, normalized);
    } catch (err) {
      // Tetap kembalikan data ternormalisasi meski lock sibuk
    } finally {
      try { lock.releaseLock(); } catch (e) {}
    }
  }

  return normalized;
}

function normalizeRombelGas_(val) {
  const raw = String(val || '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  const m = raw.match(/^(XII|XI|X)[\s\-_.]*M[\s\-_.]*([12])$/i);
  if (m) return m[1].toUpperCase() + '-M' + m[2];
  return raw;
}

function normalizeJenjangGas_(val) {
  const clean = String(val || '').trim().toUpperCase();
  if (clean === 'SLTA' || clean === 'MA') return 'SMA';
  if (clean === 'MAK') return 'SMK';
  if (clean === 'MI') return 'SD';
  if (clean === 'MTS') return 'SMP';
  return VALID_JENJANG.indexOf(clean) !== -1 ? clean : 'SMA';
}

function sanitizeStudent_(s, fallbackId, existing) {
  const prev = existing || {};
  const nama = String(s.nama !== undefined ? s.nama : (prev.nama || '')).trim().replace(/\s+/g, ' ').toUpperCase();
  const nisn = String(s.nisn !== undefined ? s.nisn : (prev.nisn || '')).trim();
  if (!nama) {
    throw new Error('Nama peserta wajib diisi.');
  }
  if (!/^\d{10}$/.test(nisn)) {
    throw new Error('NISN "' + (nisn || '(kosong)') + '" wajib terdiri dari tepat 10 digit angka.');
  }

  const rawJk = String(s.jk !== undefined ? s.jk : (prev.jk || 'L')).trim().toUpperCase();
  const jk = rawJk === 'P' ? 'P' : 'L';
  const rawStatus = String(s.status !== undefined ? s.status : (prev.status || 'Aktif')).trim();
  const status = ['Aktif', 'Susulan', 'Nonaktif'].indexOf(rawStatus) !== -1 ? rawStatus : 'Aktif';
  const rawFoto = s.foto !== undefined ? s.foto : (prev.foto || '');
  const foto = sanitizeImageDataUrl_(rawFoto, APP_CONFIG.MAX_STUDENT_PHOTO_LENGTH, 'Pas foto siswa');

  const isDeactivated = status === 'Nonaktif';

  return {
    id: String(s.id || fallbackId || prev.id || generateId_('std')).trim(),
    noPeserta: isDeactivated ? '' : String(s.noPeserta !== undefined ? s.noPeserta : (prev.noPeserta || '')).trim(),
    nis: String(s.nis !== undefined ? s.nis : (prev.nis || '')).trim(),
    nisn: nisn,
    nama: nama,
    jk: jk,
    tempatLahir: String(s.tempatLahir !== undefined ? s.tempatLahir : (prev.tempatLahir || '')).trim(),
    tanggalLahir: String(s.tanggalLahir !== undefined ? s.tanggalLahir : (prev.tanggalLahir || '')).trim(),
    jenjang: normalizeJenjangGas_(s.jenjang !== undefined ? s.jenjang : (prev.jenjang || 'SMA')),
    tingkat: String(s.tingkat !== undefined ? s.tingkat : (prev.tingkat || '')).trim(),
    kelas: normalizeRombelGas_(s.kelas !== undefined ? s.kelas : (prev.kelas || '')),
    jurusan: String(s.jurusan !== undefined ? s.jurusan : (prev.jurusan || '')).trim(),
    ruang: isDeactivated ? '' : String(s.ruang !== undefined ? s.ruang : (prev.ruang || '')).trim(),
    noKursi: isDeactivated ? '' : String(s.noKursi !== undefined ? s.noKursi : (prev.noKursi || '')).trim(),
    sesi: String(s.sesi !== undefined ? s.sesi : (prev.sesi || '1')).trim(),
    status: status,
    foto: foto,
    updatedAt: nowIso_(),
    noUrutDapodik: String(s.noUrutDapodik !== undefined ? s.noUrutDapodik : (prev.noUrutDapodik || '')).trim()
  };
}

function saveStudent_(payload) {
  if (!payload || !String(payload.nama || '').trim()) {
    throw new Error('Nama peserta wajib diisi.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const students = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);
    const id = String(payload.id || '').trim();
    const idx = id ? students.findIndex(item => item.id === id) : -1;
    const existing = idx !== -1 ? students[idx] : null;
    const dupNisn = students.find(item => item.nisn === String(payload.nisn || '').trim() && item.id !== (existing ? existing.id : ''));
    if (dupNisn) {
      throw new Error('NISN "' + payload.nisn + '" sudah terdaftar atas nama ' + dupNisn.nama + '.');
    }
    const record = sanitizeStudent_(payload, id, existing);

    if (idx === -1) {
      students.push(record);
    } else {
      students[idx] = record;
    }

    writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, students);
    syncSpreadsheetViews_();
    return students;
  } finally {
    lock.releaseLock();
  }
}

function importStudents_(payload) {
  const incoming = Array.isArray(payload && payload.students) ? payload.students : [];
  const mode = String((payload && payload.mode) || 'merge');
  if (incoming.length === 0) {
    throw new Error('Tidak ada data siswa untuk diimpor.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let students = mode === 'replace' ? [] : readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);

    incoming.forEach(item => {
      if (!item || !String(item.nama || '').trim()) return;
      const itemNisn = String(item.nisn || '').trim();
      const matchIdx = students.findIndex(existing =>
        (item.id && existing.id === item.id) ||
        (itemNisn && existing.nisn === itemNisn)
      );
      const existing = matchIdx !== -1 ? students[matchIdx] : null;
      // Saat impor biodata di Kelola Siswa, pertahankan noPeserta/ruang/noKursi/foto lama jika tidak disertakan
      const safeBiodata = {
        id: existing ? existing.id : '',
        noUrutDapodik: item.noUrutDapodik,
        nis: item.nis,
        nisn: itemNisn,
        nama: item.nama,
        jk: item.jk,
        tempatLahir: item.tempatLahir,
        tanggalLahir: item.tanggalLahir,
        jenjang: item.jenjang,
        tingkat: item.tingkat,
        kelas: item.kelas,
        jurusan: item.jurusan,
        status: item.status
      };
      const clean = sanitizeStudent_(safeBiodata, existing ? existing.id : '', existing);
      if (matchIdx !== -1) {
        students[matchIdx] = clean;
      } else {
        students.push(clean);
      }
    });

    writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, students);
    syncSpreadsheetViews_();
    return students;
  } finally {
    lock.releaseLock();
  }
}

function deleteStudent_(payload) {
  const ids = Array.isArray(payload && payload.ids)
    ? payload.ids
    : (payload && payload.id ? [payload.id] : []);

  if (ids.length === 0) throw new Error('Pilih minimal satu siswa untuk dihapus.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const idSet = {};
    ids.forEach(id => { idSet[String(id)] = true; });
    const remaining = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS).filter(s => !idSet[s.id]);
    writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, remaining);
    syncSpreadsheetViews_();
    return remaining;
  } finally {
    lock.releaseLock();
  }
}

function bulkUpdateStudents_(payload) {
  const updates = Array.isArray(payload && payload.students) ? payload.students : [];
  if (updates.length === 0) return readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const students = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);
    const map = {};
    students.forEach((s, idx) => { map[s.id] = idx; });

    updates.forEach(u => {
      if (u && u.id && map[u.id] !== undefined) {
        const prev = students[map[u.id]];
        students[map[u.id]] = sanitizeStudent_(u, u.id, prev);
      }
    });

    writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, students);
    syncSpreadsheetViews_();
    return students;
  } finally {
    lock.releaseLock();
  }
}

function compareNatural_(a, b) {
  const pa = String(a || '').trim().toUpperCase().match(/(\d+|\D+)/g) || [];
  const pb = String(b || '').trim().toUpperCase().match(/(\d+|\D+)/g) || [];
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    if (i >= pa.length) return -1;
    if (i >= pb.length) return 1;
    const sa = pa[i];
    const sb = pb[i];
    if (/^\d+$/.test(sa) && /^\d+$/.test(sb)) {
      const diff = Number(sa) - Number(sb);
      if (diff !== 0) return diff;
    } else if (sa !== sb) {
      return sa < sb ? -1 : 1;
    }
  }
  return 0;
}

/**
 * Menyusun ulang sheet laporan SiswaPerRombel & SebaranRuang langsung dari SSOT Students.
 */
function syncSpreadsheetViews_() {
  const students = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);

  const byRombel = students.slice().sort(function (a, b) {
    const ka = String(a.kelas || '').trim();
    const kb = String(b.kelas || '').trim();
    if (!ka && kb) return 1;
    if (ka && !kb) return -1;
    const cmpKelas = compareNatural_(ka, kb);
    if (cmpKelas !== 0) return cmpKelas;
    return String(a.nama || '').localeCompare(String(b.nama || ''));
  });

  const rombelRows = byRombel.map(function (s, idx) {
    return {
      no: String(idx + 1),
      kelas: String(s.kelas || '').trim() || '-',
      tingkat: s.tingkat || '',
      jurusan: s.jurusan || '',
      noPeserta: s.noPeserta || '',
      nisn: s.nisn || '',
      nis: s.nis || '',
      nama: s.nama || '',
      jk: s.jk || '',
      ruang: s.ruang || '',
      noKursi: s.noKursi || '',
      sesi: s.sesi || '',
      status: s.status || 'Aktif'
    };
  });

  const activeStudents = students.filter(function (s) {
    return String(s.status || 'Aktif') !== 'Nonaktif';
  });

  const byRoom = activeStudents.slice().sort(function (a, b) {
    const ra = String(a.ruang || '').trim();
    const rb = String(b.ruang || '').trim();
    if (!ra && rb) return 1;
    if (ra && !rb) return -1;
    const cmpRoom = compareNatural_(ra, rb);
    if (cmpRoom !== 0) return cmpRoom;
    const sa = Number(a.noKursi) || 9999;
    const sb = Number(b.noKursi) || 9999;
    if (sa !== sb) return sa - sb;
    const cmpKelas = compareNatural_(a.kelas, b.kelas);
    if (cmpKelas !== 0) return cmpKelas;
    return String(a.nama || '').localeCompare(String(b.nama || ''));
  });

  const roomRows = byRoom.map(function (s) {
    return {
      ruang: String(s.ruang || '').trim() || 'BELUM DIBAGI',
      noKursi: s.noKursi || '',
      kelas: String(s.kelas || '').trim() || '-',
      noPeserta: s.noPeserta || '',
      nisn: s.nisn || '',
      nama: s.nama || '',
      sesi: s.sesi || ''
    };
  });

  writeSheetObjects_(APP_CONFIG.SHEETS.SISWA_PER_ROMBEL, rombelRows);
  writeSheetObjects_(APP_CONFIG.SHEETS.SEBARAN_RUANG, roomRows);

  const rombelSet = {};
  const roomSet = {};
  students.forEach(function (s) {
    const k = String(s.kelas || '').trim();
    const r = String(s.ruang || '').trim();
    if (k) rombelSet[k] = true;
    if (r) roomSet[r] = true;
  });

  return {
    ok: true,
    studentCount: students.length,
    rombelCount: Object.keys(rombelSet).length,
    roomCount: Object.keys(roomSet).length
  };
}

function syncDatabaseViews_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return syncSpreadsheetViews_();
  } finally {
    lock.releaseLock();
  }
}

function getExamArchives_() {
  const rows = readSheetObjects_(APP_CONFIG.SHEETS.EXAM_ARCHIVE);
  const grouped = {};
  const order = [];

  rows.forEach(function (r) {
    const key = String(r.periodKey || '').trim();
    if (!key) return;
    if (!grouped[key]) {
      grouped[key] = {
        periodKey: key,
        examCode: r.examCode || 'SAS',
        examYear: r.examYear || '',
        semester: r.semester || '1',
        sortMode: r.sortMode || 'per-kelas',
        classOrder: r.classOrder || 'desc',
        startNumber: Number(r.startNumber || 1),
        updatedAt: r.updatedAt || '',
        records: []
      };
      order.push(key);
    }
    grouped[key].records.push({
      studentId: r.studentId || '',
      nisn: r.nisn || '',
      nama: r.nama || '',
      kelas: r.kelas || '',
      noPeserta: r.noPeserta || '',
      ruang: r.ruang || '',
      noKursi: r.noKursi || '',
      sesi: r.sesi || '1'
    });
  });

  return order.map(function (k) { return grouped[k]; });
}

function syncArchiveRoomsForStudents_(activePeriodKey, students) {
  const key = String(activePeriodKey || '').trim();
  if (!key) return;
  const rows = readSheetObjects_(APP_CONFIG.SHEETS.EXAM_ARCHIVE);
  if (!rows.some(function (r) { return r.periodKey === key; })) return;

  const studentById = {};
  (students || []).forEach(function (s) { studentById[s.id] = s; });
  const ts = nowIso_();
  rows.forEach(function (r) {
    if (r.periodKey !== key) return;
    const st = studentById[r.studentId];
    if (st) {
      r.ruang = st.ruang || '';
      r.noKursi = st.noKursi || '';
      r.sesi = st.sesi || r.sesi || '1';
      r.updatedAt = ts;
    }
  });
  writeSheetObjects_(APP_CONFIG.SHEETS.EXAM_ARCHIVE, rows);
}

function saveExamNumbering_(payload) {
  const examCode = String((payload && payload.examCode) || 'SAS').trim().toUpperCase();
  const examYear = String((payload && payload.examYear) || '').trim();
  const semester = String((payload && payload.semester) || '1').trim();
  if (!examCode || !examYear || !semester) {
    throw new Error('Jenis ujian, tahun, dan semester wajib diisi.');
  }

  const sortMode = payload.sortMode === 'per-abjad' ? 'per-abjad' : 'per-kelas';
  const classOrder = payload.classOrder === 'asc' ? 'asc' : 'desc';
  const startNumber = Math.max(1, Number(payload.startNumber || 1));
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  const periodKey = examCode + '-' + examYear + '-' + semester;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const students = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);
    const allArchiveRows = readSheetObjects_(APP_CONFIG.SHEETS.EXAM_ARCHIVE);
    const existingPeriodRows = allArchiveRows.filter(function (r) { return r.periodKey === periodKey; });
    const otherArchiveRows = allArchiveRows.filter(function (r) { return r.periodKey !== periodKey; });

    const prevSettings = getSettingsMap_();
    const isSameActivePeriod = prevSettings.activeExamPeriodKey === periodKey;
    const isFirstSaveWithoutPrevKey = !prevSettings.activeExamPeriodKey && existingPeriodRows.length === 0;

    const existingPeriodMap = {};
    existingPeriodRows.forEach(function (r) {
      if (r.studentId) existingPeriodMap[r.studentId] = r;
    });

    const entryMap = {};
    entries.forEach(function (e) {
      if (e && e.id) entryMap[String(e.id)] = String(e.noPeserta || '').trim();
    });

    const ts = nowIso_();
    const newPeriodRows = [];

    students.forEach(function (s) {
      if (String(s.status || 'Aktif') === 'Nonaktif') {
        s.noPeserta = '';
        s.ruang = '';
        s.noKursi = '';
        s.updatedAt = ts;
        return;
      }

      const nextNo = entryMap[s.id] !== undefined
        ? entryMap[s.id]
        : (existingPeriodMap[s.id] ? existingPeriodMap[s.id].noPeserta : '');

      const prevPeriodRec = existingPeriodMap[s.id];
      let nextRuang = '';
      let nextKursi = '';
      let nextSesi = s.sesi || '1';

      if (prevPeriodRec) {
        nextRuang = prevPeriodRec.ruang || '';
        nextKursi = prevPeriodRec.noKursi || '';
        nextSesi = prevPeriodRec.sesi || nextSesi;
      } else if (isSameActivePeriod || isFirstSaveWithoutPrevKey) {
        nextRuang = s.ruang || '';
        nextKursi = s.noKursi || '';
      }

      s.noPeserta = nextNo;
      s.ruang = nextRuang;
      s.noKursi = nextKursi;
      s.sesi = nextSesi;
      s.updatedAt = ts;

      newPeriodRows.push({
        periodKey: periodKey,
        examCode: examCode,
        examYear: examYear,
        semester: semester,
        sortMode: sortMode,
        classOrder: classOrder,
        startNumber: String(startNumber),
        studentId: s.id,
        nisn: s.nisn || '',
        nama: s.nama || '',
        kelas: s.kelas || '',
        noPeserta: nextNo,
        ruang: nextRuang,
        noKursi: nextKursi,
        sesi: nextSesi,
        updatedAt: ts
      });
    });

    writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, students);
    writeSheetObjects_(APP_CONFIG.SHEETS.EXAM_ARCHIVE, otherArchiveRows.concat(newPeriodRows));
    const savedSettings = saveSettingsMap_({
      activeExamPeriodKey: periodKey,
      activeExamCode: examCode,
      activeExamYear: examYear,
      activeExamSemester: semester
    });
    syncSpreadsheetViews_();

    return {
      students: students,
      settings: savedSettings,
      seating: getExamBundle_(students).seating,
      examArchives: getExamArchives_()
    };
  } finally {
    lock.releaseLock();
  }
}

function saveExamRooms_(payload) {
  const assignments = Array.isArray(payload && payload.assignments) ? payload.assignments : [];
  const seatingConfigs = Array.isArray(payload && payload.seatingConfigs) ? payload.seatingConfigs : [];
  const activeKey = String((payload && payload.periodKey) || getSettingsMap_().activeExamPeriodKey || '').trim();

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const students = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);
    const assignMap = {};
    assignments.forEach(function (a) {
      if (a && a.id) assignMap[String(a.id)] = a;
    });

    const ts = nowIso_();
    students.forEach(function (s) {
      if (String(s.status || 'Aktif') === 'Nonaktif') {
        s.ruang = '';
        s.noKursi = '';
        s.updatedAt = ts;
        return;
      }
      const upd = assignMap[s.id];
      if (upd) {
        s.ruang = String(upd.ruang || '').trim();
        s.noKursi = String(upd.noKursi || '').trim();
        s.sesi = String(upd.sesi || s.sesi || '1').trim();
        s.updatedAt = ts;
      }
    });

    writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, students);

    if (seatingConfigs.length > 0) {
      const existingList = readSheetObjects_(APP_CONFIG.SHEETS.SEATING);
      const nextList = payload.replaceSeating === true ? [] : existingList;
      seatingConfigs.forEach(function (cfg) {
        if (!cfg || !String(cfg.ruang || '').trim()) return;
        const ruang = String(cfg.ruang).trim();
        const entry = {
          ruang: ruang,
          namaRuang: String(cfg.namaRuang || ruang),
          rows: String(Math.max(2, Number(cfg.rows || 5))),
          cols: String(Math.max(2, Number(cfg.cols || 4))),
          layoutType: String(cfg.layoutType || 'regular'),
          deskGap: String(cfg.deskGap || 'single'),
          updatedAt: ts
        };
        const idx = nextList.findIndex(function (d) { return d.ruang === ruang; });
        if (idx === -1) nextList.push(entry);
        else nextList[idx] = entry;
      });
      writeSheetObjects_(APP_CONFIG.SHEETS.SEATING, nextList);
    }

    syncArchiveRoomsForStudents_(activeKey, students);
    syncSpreadsheetViews_();

    return {
      students: students,
      seating: getExamBundle_(students).seating,
      examArchives: getExamArchives_()
    };
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 5. ATUR UJIAN (DENAH SSOT DARI STUDENTS, TATA TERTIB, JADWAL, PENGAWAS, ABSEN)
 * ========================================================================== */

function deriveRoomAssignmentsFromStudents_(students, ruang) {
  const assignments = {};
  (students || []).forEach(function (s) {
    if (String(s.status || 'Aktif') === 'Nonaktif') return;
    if (String(s.ruang || '').trim() !== ruang) return;
    const seat = String(s.noKursi || '').trim();
    if (seat) {
      assignments[seat] = s.id;
    }
  });
  return assignments;
}

function applySeatingAssignmentsToStudents_(students, ruang, assignmentsObj) {
  if (!assignmentsObj || typeof assignmentsObj !== 'object') return false;
  let changed = false;
  const assignedSeatByStudent = {};
  Object.keys(assignmentsObj).forEach(function (seatNo) {
    const sid = String(assignmentsObj[seatNo] || '').trim();
    if (sid) assignedSeatByStudent[sid] = String(seatNo).trim();
  });

  const ts = nowIso_();
  students.forEach(function (s) {
    if (assignedSeatByStudent[s.id] !== undefined) {
      const nextSeat = assignedSeatByStudent[s.id];
      if (s.ruang !== ruang || s.noKursi !== nextSeat) {
        s.ruang = ruang;
        s.noKursi = nextSeat;
        s.updatedAt = ts;
        changed = true;
      }
    } else if (String(s.ruang || '').trim() === ruang && Object.keys(assignedSeatByStudent).length > 0) {
      if (s.noKursi !== '') {
        s.noKursi = '';
        s.updatedAt = ts;
        changed = true;
      }
    }
  });
  return changed;
}

function getExamBundle_(preloadedStudents) {
  const students = preloadedStudents || readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);

  const rules = readSheetObjects_(APP_CONFIG.SHEETS.RULES)
    .sort((a, b) => Number(a.urutan || 0) - Number(b.urutan || 0))
    .map(r => ({
      id: r.id,
      urutan: Number(r.urutan || 0),
      isi: r.isi,
      aktif: String(r.aktif).toLowerCase() !== 'false',
      updatedAt: r.updatedAt
    }));

  // Bangun daftar konfigurasi ruang & isi kursi langsung dari SSOT Students
  const storedSeating = readSheetObjects_(APP_CONFIG.SHEETS.SEATING);
  const roomSet = {};
  storedSeating.forEach(d => { if (d.ruang) roomSet[d.ruang] = true; });
  students.forEach(s => {
    const r = String(s.ruang || '').trim();
    if (r && String(s.status || 'Aktif') !== 'Nonaktif') roomSet[r] = true;
  });

  const seating = Object.keys(roomSet).sort(compareNatural_).map(ruang => {
    const d = storedSeating.find(item => item.ruang === ruang) || {};
    const assignments = deriveRoomAssignmentsFromStudents_(students, ruang);
    const maxSeat = Object.keys(assignments).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
    const cols = Math.max(2, Number(d.cols || 4));
    const rows = Math.max(Number(d.rows || 5), Math.ceil(maxSeat / cols) || 5);
    return {
      ruang: ruang,
      namaRuang: d.namaRuang || ruang,
      rows: rows,
      cols: cols,
      layoutType: d.layoutType || 'regular',
      deskGap: d.deskGap || 'single',
      assignments: assignments,
      updatedAt: d.updatedAt || ''
    };
  });

  const schedules = readSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES);
  const supervisors = readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS);
  const supervisorSchedules = readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISOR_SCHEDULES);
  const attendance = readSheetObjects_(APP_CONFIG.SHEETS.ATTENDANCE).map(a => {
    let records = {};
    try {
      records = a.recordsJson ? JSON.parse(a.recordsJson) : {};
    } catch (e) {
      records = {};
    }
    return {
      id: a.id,
      tanggal: a.tanggal,
      sesi: a.sesi,
      ruang: a.ruang,
      jadwalId: a.jadwalId,
      mataPelajaran: a.mataPelajaran,
      records: records,
      beritaAcara: a.beritaAcara,
      pengawasNama: a.pengawasNama,
      updatedAt: a.updatedAt
    };
  });

  return {
    rules: rules,
    seating: seating,
    schedules: schedules,
    supervisors: supervisors,
    supervisorSchedules: supervisorSchedules,
    attendance: attendance
  };
}

function saveRules_(payload) {
  const rules = Array.isArray(payload && payload.rules) ? payload.rules : [];
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const formatted = rules.map((r, idx) => ({
      id: String(r.id || generateId_('rule')),
      urutan: String(idx + 1),
      isi: String(r.isi || '').trim(),
      aktif: r.aktif === false ? 'false' : 'true',
      updatedAt: nowIso_()
    })).filter(r => r.isi !== '');

    writeSheetObjects_(APP_CONFIG.SHEETS.RULES, formatted);
    return getExamBundle_().rules;
  } finally {
    lock.releaseLock();
  }
}

function saveSeating_(payload) {
  const ruang = String((payload && payload.ruang) || '').trim();
  if (!ruang) throw new Error('Nama/kode ruang wajib diisi.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const list = readSheetObjects_(APP_CONFIG.SHEETS.SEATING);
    const entry = {
      ruang: ruang,
      namaRuang: String(payload.namaRuang || ruang),
      rows: String(Math.max(2, Number(payload.rows || 5))),
      cols: String(Math.max(2, Number(payload.cols || 4))),
      layoutType: String(payload.layoutType || 'regular'),
      deskGap: String(payload.deskGap || 'single'),
      updatedAt: nowIso_()
    };

    const idx = list.findIndex(d => d.ruang === ruang);
    if (idx === -1) list.push(entry);
    else list[idx] = entry;
    writeSheetObjects_(APP_CONFIG.SHEETS.SEATING, list);

    // Sinkronkan penempatan kursi langsung ke SSOT Students & ArsipUjian aktif
    const students = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);
    if (payload.assignments && applySeatingAssignmentsToStudents_(students, ruang, payload.assignments)) {
      writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, students);
      syncArchiveRoomsForStudents_(getSettingsMap_().activeExamPeriodKey, students);
      syncSpreadsheetViews_();
    }

    return {
      seating: getExamBundle_(students).seating,
      students: students
    };
  } finally {
    lock.releaseLock();
  }
}

function importSeatingBatch_(payload) {
  const incoming = Array.isArray(payload && payload.items) ? payload.items : [];
  const mode = String((payload && payload.mode) || 'merge');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let list = mode === 'replace' ? [] : readSheetObjects_(APP_CONFIG.SHEETS.SEATING);
    const students = readSheetObjects_(APP_CONFIG.SHEETS.STUDENTS);
    let studentsChanged = false;

    incoming.forEach(item => {
      if (!item || !String(item.ruang || '').trim()) return;
      const ruang = String(item.ruang).trim();
      const idx = list.findIndex(d => d.ruang === ruang);
      const entry = {
        ruang: ruang,
        namaRuang: String(item.namaRuang || (idx !== -1 ? list[idx].namaRuang : ruang)),
        rows: String(Math.max(2, Number(item.rows || (idx !== -1 ? list[idx].rows : 5)))),
        cols: String(Math.max(2, Number(item.cols || (idx !== -1 ? list[idx].cols : 4)))),
        layoutType: String(item.layoutType || 'regular'),
        deskGap: String(item.deskGap || 'single'),
        updatedAt: nowIso_()
      };
      if (idx === -1) list.push(entry);
      else list[idx] = entry;

      if (item.assignments && applySeatingAssignmentsToStudents_(students, ruang, item.assignments)) {
        studentsChanged = true;
      }
    });

    writeSheetObjects_(APP_CONFIG.SHEETS.SEATING, list);
    if (studentsChanged) {
      writeSheetObjects_(APP_CONFIG.SHEETS.STUDENTS, students);
      syncArchiveRoomsForStudents_(getSettingsMap_().activeExamPeriodKey, students);
      syncSpreadsheetViews_();
    }
    return {
      seating: getExamBundle_(students).seating,
      students: students
    };
  } finally {
    lock.releaseLock();
  }
}

function saveSchedule_(payload) {
  if (!payload || !String(payload.mataPelajaran || '').trim()) {
    throw new Error('Mata pelajaran / mata uji wajib diisi.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const list = readSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES);
    const id = String(payload.id || '').trim() || generateId_('jdw');
    const item = {
      id: id,
      hari: String(payload.hari || ''),
      tanggal: String(payload.tanggal || ''),
      jamMulai: String(payload.jamMulai || ''),
      jamSelesai: String(payload.jamSelesai || ''),
      sesi: String(payload.sesi || '1'),
      mataPelajaran: String(payload.mataPelajaran || '').trim(),
      tingkat: String(payload.tingkat || 'Semua'),
      jurusan: String(payload.jurusan || 'Semua'),
      keterangan: String(payload.keterangan || ''),
      updatedAt: nowIso_()
    };

    const idx = list.findIndex(s => s.id === id);
    if (idx === -1) list.push(item);
    else list[idx] = item;

    writeSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES, list);
    return list;
  } finally {
    lock.releaseLock();
  }
}

function importSchedules_(payload) {
  const incoming = Array.isArray(payload && payload.items) ? payload.items : [];
  const mode = String((payload && payload.mode) || 'merge');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let list = mode === 'replace' ? [] : readSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES);
    const ts = nowIso_();
    incoming.forEach(item => {
      if (!item || !String(item.mataPelajaran || '').trim()) return;
      const mapel = String(item.mataPelajaran || '').trim();
      const tanggal = String(item.tanggal || '').trim();
      const sesi = String(item.sesi || '1').trim();
      const tingkat = String(item.tingkat || 'Semua').trim();

      const dupIdx = list.findIndex(s =>
        s.mataPelajaran.toLowerCase() === mapel.toLowerCase() &&
        s.tanggal === tanggal &&
        String(s.sesi || '1') === sesi &&
        String(s.tingkat || 'Semua').toLowerCase() === tingkat.toLowerCase()
      );

      const entry = {
        id: dupIdx !== -1 ? list[dupIdx].id : String(item.id || generateId_('jdw')),
        hari: String(item.hari || ''),
        tanggal: tanggal,
        jamMulai: String(item.jamMulai || ''),
        jamSelesai: String(item.jamSelesai || ''),
        sesi: sesi,
        mataPelajaran: mapel,
        tingkat: tingkat,
        jurusan: String(item.jurusan || 'Semua'),
        keterangan: String(item.keterangan || ''),
        updatedAt: ts
      };

      if (dupIdx !== -1) list[dupIdx] = entry;
      else list.push(entry);
    });
    writeSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES, list);
    return list;
  } finally {
    lock.releaseLock();
  }
}

function deleteSchedule_(payload) {
  const id = String((payload && payload.id) || '').trim();
  if (!id) throw new Error('ID jadwal wajib diisi.');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const remaining = readSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES).filter(s => s.id !== id);
    writeSheetObjects_(APP_CONFIG.SHEETS.SCHEDULES, remaining);
    return remaining;
  } finally {
    lock.releaseLock();
  }
}

function saveSupervisor_(payload) {
  if (!payload || !String(payload.nama || '').trim()) {
    throw new Error('Nama pengawas wajib diisi.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const list = readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS);
    const id = String(payload.id || '').trim() || generateId_('pgw');
    const item = {
      id: id,
      kode: String(payload.kode || '').trim(),
      nama: String(payload.nama || '').trim(),
      nip: String(payload.nip || '').trim(),
      jabatan: String(payload.jabatan || 'Guru / Pengawas').trim(),
      noHp: String(payload.noHp || '').trim(),
      updatedAt: nowIso_()
    };
    const idx = list.findIndex(p => p.id === id);
    if (idx === -1) list.push(item);
    else list[idx] = item;
    writeSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS, list);
    return list;
  } finally {
    lock.releaseLock();
  }
}

function importSupervisors_(payload) {
  const incoming = Array.isArray(payload && payload.items) ? payload.items : [];
  const mode = String((payload && payload.mode) || 'merge');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let list = mode === 'replace' ? [] : readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS);
    const ts = nowIso_();
    incoming.forEach(item => {
      if (!item || !String(item.nama || '').trim()) return;
      const kode = String(item.kode || '').trim();
      const nama = String(item.nama || '').trim();
      const idx = list.findIndex(p =>
        (kode && p.kode && p.kode.toLowerCase() === kode.toLowerCase()) ||
        p.nama.toLowerCase() === nama.toLowerCase()
      );
      const entry = {
        id: idx !== -1 ? list[idx].id : String(item.id || generateId_('pgw')),
        kode: kode,
        nama: nama,
        nip: String(item.nip || '').trim(),
        jabatan: String(item.jabatan || 'Guru / Pengawas').trim(),
        noHp: String(item.noHp || '').trim(),
        updatedAt: ts
      };
      if (idx === -1) list.push(entry);
      else list[idx] = entry;
    });
    writeSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS, list);
    return list;
  } finally {
    lock.releaseLock();
  }
}

function deleteSupervisor_(payload) {
  const id = String((payload && payload.id) || '').trim();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const remaining = readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS).filter(p => p.id !== id);
    writeSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS, remaining);
    return remaining;
  } finally {
    lock.releaseLock();
  }
}

function saveSupervisorSchedule_(payload) {
  if (!payload || !String(payload.ruang || '').trim()) {
    throw new Error('Ruang ujian wajib diisi.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const list = readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISOR_SCHEDULES);
    const id = String(payload.id || '').trim() || generateId_('jpw');
    const item = {
      id: id,
      tanggal: String(payload.tanggal || ''),
      jamMulai: String(payload.jamMulai || ''),
      jamSelesai: String(payload.jamSelesai || ''),
      sesi: String(payload.sesi || '1'),
      ruang: String(payload.ruang || '').trim(),
      mataPelajaran: String(payload.mataPelajaran || '').trim(),
      pengawas1Id: String(payload.pengawas1Id || ''),
      pengawas2Id: '',
      catatan: String(payload.catatan || ''),
      updatedAt: nowIso_()
    };
    const idx = list.findIndex(j => j.id === id);
    if (idx === -1) list.push(item);
    else list[idx] = item;
    writeSheetObjects_(APP_CONFIG.SHEETS.SUPERVISOR_SCHEDULES, list);
    return list;
  } finally {
    lock.releaseLock();
  }
}

function importSupervisorSchedules_(payload) {
  const incoming = Array.isArray(payload && payload.schedules) ? payload.schedules : [];
  const newSups = Array.isArray(payload && payload.newSupervisors) ? payload.newSupervisors : [];
  const mode = String((payload && payload.mode) || 'merge');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sups = readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS);
    const ts = nowIso_();
    newSups.forEach(ns => {
      if (!ns || !String(ns.nama || '').trim()) return;
      const exists = sups.some(p => p.id === ns.id || p.nama.toLowerCase() === String(ns.nama).toLowerCase());
      if (!exists) {
        sups.push({
          id: String(ns.id || generateId_('pgw')),
          kode: String(ns.kode || ''),
          nama: String(ns.nama).trim(),
          nip: String(ns.nip || ''),
          jabatan: String(ns.jabatan || 'Guru / Pengawas'),
          noHp: String(ns.noHp || ''),
          updatedAt: ts
        });
      }
    });
    writeSheetObjects_(APP_CONFIG.SHEETS.SUPERVISORS, sups);

    let list = mode === 'replace' ? [] : readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISOR_SCHEDULES);
    incoming.forEach(item => {
      if (!item || !String(item.ruang || '').trim()) return;
      const ruang = String(item.ruang).trim();
      const tanggal = String(item.tanggal).trim();
      const sesi = String(item.sesi || '1').trim();
      const jamMulai = String(item.jamMulai || '').trim();
      const dupIdx = list.findIndex(j =>
        j.ruang === ruang &&
        j.tanggal === tanggal &&
        String(j.sesi || '1') === sesi &&
        String(j.jamMulai || '').trim() === jamMulai
      );
      const entry = {
        id: dupIdx !== -1 ? list[dupIdx].id : String(item.id || generateId_('jpw')),
        tanggal: tanggal,
        jamMulai: String(item.jamMulai || ''),
        jamSelesai: String(item.jamSelesai || ''),
        sesi: sesi,
        ruang: ruang,
        mataPelajaran: String(item.mataPelajaran || '').trim(),
        pengawas1Id: String(item.pengawas1Id || ''),
        pengawas2Id: '',
        catatan: String(item.catatan || ''),
        updatedAt: ts
      };
      if (dupIdx !== -1) list[dupIdx] = entry;
      else list.push(entry);
    });
    writeSheetObjects_(APP_CONFIG.SHEETS.SUPERVISOR_SCHEDULES, list);
    return { supervisors: sups, supervisorSchedules: list };
  } finally {
    lock.releaseLock();
  }
}

function deleteSupervisorSchedule_(payload) {
  const id = String((payload && payload.id) || '').trim();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const remaining = readSheetObjects_(APP_CONFIG.SHEETS.SUPERVISOR_SCHEDULES).filter(j => j.id !== id);
    writeSheetObjects_(APP_CONFIG.SHEETS.SUPERVISOR_SCHEDULES, remaining);
    return remaining;
  } finally {
    lock.releaseLock();
  }
}

function saveAttendance_(payload) {
  const ruang = String((payload && payload.ruang) || '').trim();
  if (!ruang) throw new Error('Ruang ujian wajib dipilih.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const list = readSheetObjects_(APP_CONFIG.SHEETS.ATTENDANCE);
    const id = String(payload.id || (ruang + '_' + (payload.jadwalId || 'umum') + '_' + (payload.sesi || '1'))).trim();
    const item = {
      id: id,
      tanggal: String(payload.tanggal || ''),
      sesi: String(payload.sesi || '1'),
      ruang: ruang,
      jadwalId: String(payload.jadwalId || ''),
      mataPelajaran: String(payload.mataPelajaran || ''),
      recordsJson: JSON.stringify(payload.records || {}),
      beritaAcara: String(payload.beritaAcara || ''),
      pengawasNama: String(payload.pengawasNama || ''),
      updatedAt: nowIso_()
    };

    const idx = list.findIndex(a => a.id === id);
    if (idx === -1) list.push(item);
    else list[idx] = item;

    writeSheetObjects_(APP_CONFIG.SHEETS.ATTENDANCE, list);
    return getExamBundle_().attendance;
  } finally {
    lock.releaseLock();
  }
}

function importAttendanceBatch_(payload) {
  const incoming = Array.isArray(payload && payload.items) ? payload.items : [];
  const mode = String((payload && payload.mode) || 'merge');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let list = mode === 'replace' ? [] : readSheetObjects_(APP_CONFIG.SHEETS.ATTENDANCE);
    const ts = nowIso_();
    incoming.forEach(item => {
      if (!item || !String(item.ruang || '').trim()) return;
      const ruang = String(item.ruang).trim();
      const id = String(item.id || (ruang + '_' + (item.jadwalId || 'umum') + '_' + (item.sesi || '1'))).trim();
      const entry = {
        id: id,
        tanggal: String(item.tanggal || ''),
        sesi: String(item.sesi || '1'),
        ruang: ruang,
        jadwalId: String(item.jadwalId || ''),
        mataPelajaran: String(item.mataPelajaran || ''),
        recordsJson: JSON.stringify(item.records || {}),
        beritaAcara: String(item.beritaAcara || ''),
        pengawasNama: String(item.pengawasNama || ''),
        updatedAt: ts
      };
      const idx = list.findIndex(a => a.id === id);
      if (idx === -1) list.push(entry);
      else list[idx] = entry;
    });
    writeSheetObjects_(APP_CONFIG.SHEETS.ATTENDANCE, list);
    return getExamBundle_().attendance;
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 6. PENGATURAN SEKOLAH, TEMA & PENYIMPANAN ASSET GAMBAR (CHUNKED BASE64)
 * ========================================================================== */

function getDefaultSettingsObject_() {
  return {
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
    landingHeadline: 'Portal Resmi Kartu & Administrasi Ujian Sekolah',
    landingSubtitle: 'Sistem terintegrasi untuk jenjang SD/MI, SMP/MTs, dan SLTA (SMA/MA & SMK/MAK) — kelola peserta, cetak kartu ujian presisi, atur jadwal, denah ruang, hingga daftar hadir.',
    showQrOnCard: 'true',
    showPhotoOnCard: 'true',
    cardBackMode: 'rules',
    activeExamPeriodKey: '',
    activeExamCode: 'SAS',
    activeExamYear: '2026',
    activeExamSemester: '1'
  };
}

function getSettingsMap_() {
  const rows = readSheetObjects_(APP_CONFIG.SHEETS.SETTINGS);
  const map = getDefaultSettingsObject_();
  rows.forEach(r => {
    if (r.key && ALLOWED_SETTING_KEYS.indexOf(r.key) !== -1) {
      map[r.key] = r.value;
    }
  });
  map.jenjang = normalizeJenjangGas_(map.jenjang);
  if (VALID_THEMES.indexOf(map.themeId) === -1) map.themeId = 'ocean-indigo';
  if (VALID_CARD_BACK_MODES.indexOf(map.cardBackMode) === -1) map.cardBackMode = 'rules';
  if (!map.jabatanPenandatangan || /^kepala\s+sekolah(\s*\/\s*tk)?$/i.test(String(map.jabatanPenandatangan).trim())) {
    map.jabatanPenandatangan = 'Ketua Panitia Ujian';
  }
  return map;
}

function saveSettingsMap_(updates) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const current = getSettingsMap_();
    Object.keys(updates || {}).forEach(k => {
      if (ALLOWED_SETTING_KEYS.indexOf(k) === -1) return;
      if (updates[k] === undefined || updates[k] === null) return;
      let val = String(updates[k]).trim();
      if (k === 'jenjang') val = normalizeJenjangGas_(val);
      if (k === 'themeId' && VALID_THEMES.indexOf(val) === -1) val = 'ocean-indigo';
      if (k === 'cardBackMode' && VALID_CARD_BACK_MODES.indexOf(val) === -1) val = 'rules';
      if (k === 'landingOverlayOpacity') {
        const num = Number(val);
        val = String(Number.isFinite(num) ? Math.min(0.95, Math.max(0.2, num)) : 0.72);
      }
      if (k === 'showQrOnCard' || k === 'showPhotoOnCard') {
        val = val === 'false' ? 'false' : 'true';
      }
      current[k] = val;
    });

    const rows = Object.keys(current).map(k => ({
      key: k,
      value: String(current[k]),
      updatedAt: nowIso_()
    }));

    writeSheetObjects_(APP_CONFIG.SHEETS.SETTINGS, rows);
    return current;
  } finally {
    lock.releaseLock();
  }
}

function getAssetsMap_() {
  const rows = readSheetObjects_(APP_CONFIG.SHEETS.ASSETS);
  const grouped = {};

  rows.forEach(r => {
    if (!r.assetKey) return;
    if (!grouped[r.assetKey]) grouped[r.assetKey] = [];
    grouped[r.assetKey].push({
      chunkIndex: Number(r.chunkIndex || 0),
      data: r.data || ''
    });
  });

  const assets = {
    logoInstansi: '',
    logoSekolah: '',
    cardBgFront: '',
    cardBgBack: '',
    landingBg: ''
  };

  Object.keys(grouped).forEach(key => {
    if (!Object.prototype.hasOwnProperty.call(assets, key)) return;
    grouped[key].sort((a, b) => a.chunkIndex - b.chunkIndex);
    const joined = grouped[key].map(item => item.data).join('');
    try {
      assets[key] = sanitizeImageDataUrl_(joined, APP_CONFIG.MAX_ASSET_LENGTH, key);
    } catch (e) {
      assets[key] = '';
    }
  });

  return assets;
}

function saveAsset_(payload) {
  const assetKey = String((payload && payload.assetKey) || '').trim();
  const allowedKeys = ['logoInstansi', 'logoSekolah', 'cardBgFront', 'cardBgBack', 'landingBg'];

  if (allowedKeys.indexOf(assetKey) === -1) {
    throw new Error('Asset key tidak valid: ' + assetKey);
  }

  const dataUrl = sanitizeImageDataUrl_(payload && payload.dataUrl, APP_CONFIG.MAX_ASSET_LENGTH, assetKey);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rows = readSheetObjects_(APP_CONFIG.SHEETS.ASSETS).filter(r => r.assetKey !== assetKey);

    if (dataUrl) {
      const chunkSize = APP_CONFIG.ASSET_CHUNK_SIZE;
      const totalChunks = Math.ceil(dataUrl.length / chunkSize);
      const mimeMatch = dataUrl.match(/^data:([^;]+);/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
      const ts = nowIso_();

      for (let i = 0; i < totalChunks; i++) {
        rows.push({
          assetKey: assetKey,
          chunkIndex: String(i),
          totalChunks: String(totalChunks),
          mimeType: mimeType,
          data: dataUrl.substring(i * chunkSize, (i + 1) * chunkSize),
          updatedAt: ts
        });
      }
    }

    writeSheetObjects_(APP_CONFIG.SHEETS.ASSETS, rows);
    return getAssetsMap_();
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 7. ENTRY POINT WEB APP (doGet & doPost) & ROUTER AKSI BERBASIS RBAC
 * ========================================================================== */

function jsonOutput_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'ping';

    if (action === 'ping') {
      return jsonOutput_({
        ok: true,
        app: APP_CONFIG.APP_NAME,
        version: APP_CONFIG.VERSION,
        timestamp: nowIso_()
      });
    }

    if (action === 'publicBootstrap') {
      if (readSheetObjects_(APP_CONFIG.SHEETS.SETTINGS).length === 0) {
        setupDatabase();
      }
      return jsonOutput_({
        ok: true,
        data: {
          settings: getSettingsMap_(),
          assets: getAssetsMap_()
        }
      });
    }

    return jsonOutput_({
      ok: false,
      error: 'Action GET tidak dikenali: ' + action
    });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || '').trim();
    const token = String(body.token || '').trim();
    const payload = body.payload || {};

    if (action === 'ping') {
      return jsonOutput_({
        ok: true,
        data: {
          app: APP_CONFIG.APP_NAME,
          version: APP_CONFIG.VERSION,
          timestamp: nowIso_()
        }
      });
    }

    if (action === 'publicBootstrap') {
      if (readSheetObjects_(APP_CONFIG.SHEETS.SETTINGS).length === 0) {
        setupDatabase();
      }
      return jsonOutput_({
        ok: true,
        data: {
          settings: getSettingsMap_(),
          assets: getAssetsMap_()
        }
      });
    }

    if (action === 'login') {
      return jsonOutput_({ ok: true, data: login_(payload) });
    }

    if (action === 'logout') {
      return jsonOutput_({ ok: true, data: logout_(token) });
    }

    const actor = requireAuth_(token);
    const WRITE_DATA_ROLES = ['Super Admin', 'Admin', 'Operator'];
    const SETTINGS_ROLES = ['Super Admin', 'Admin'];
    const SUPER_ROLES = ['Super Admin'];
    let data = null;

    switch (action) {
      case 'getAdminBootstrap': {
        const allStudents = listStudents_();
        data = {
          user: actor,
          settings: getSettingsMap_(),
          assets: getAssetsMap_(),
          students: allStudents,
          exam: getExamBundle_(allStudents),
          examArchives: getExamArchives_(),
          users: actor.role === 'Super Admin' ? listUsers_() : []
        };
        break;
      }

      case 'setupDatabase':
        requireRole_(actor, SUPER_ROLES);
        data = setupDatabase();
        break;

      case 'listStudents':
        data = listStudents_();
        break;
      case 'saveStudent':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveStudent_(payload);
        break;
      case 'importStudents':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = importStudents_(payload);
        break;
      case 'deleteStudent':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = deleteStudent_(payload);
        break;
      case 'bulkUpdateStudents':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = bulkUpdateStudents_(payload);
        break;
      case 'saveExamNumbering':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveExamNumbering_(payload);
        break;
      case 'saveExamRooms':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveExamRooms_(payload);
        break;
      case 'syncDatabaseViews':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = syncDatabaseViews_();
        break;

      case 'getExamBundle':
        data = getExamBundle_();
        break;
      case 'saveRules':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveRules_(payload);
        break;
      case 'saveSeating':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveSeating_(payload);
        break;
      case 'importSeatingBatch':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = importSeatingBatch_(payload);
        break;
      case 'saveSchedule':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveSchedule_(payload);
        break;
      case 'importSchedules':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = importSchedules_(payload);
        break;
      case 'deleteSchedule':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = deleteSchedule_(payload);
        break;
      case 'saveSupervisor':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveSupervisor_(payload);
        break;
      case 'importSupervisors':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = importSupervisors_(payload);
        break;
      case 'deleteSupervisor':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = deleteSupervisor_(payload);
        break;
      case 'saveSupervisorSchedule':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveSupervisorSchedule_(payload);
        break;
      case 'importSupervisorSchedules':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = importSupervisorSchedules_(payload);
        break;
      case 'deleteSupervisorSchedule':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = deleteSupervisorSchedule_(payload);
        break;
      case 'saveAttendance':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = saveAttendance_(payload);
        break;
      case 'importAttendanceBatch':
        requireRole_(actor, WRITE_DATA_ROLES);
        data = importAttendanceBatch_(payload);
        break;

      case 'saveSettings':
        requireRole_(actor, SETTINGS_ROLES);
        data = saveSettingsMap_(payload);
        break;
      case 'saveAsset':
        requireRole_(actor, SETTINGS_ROLES);
        data = saveAsset_(payload);
        break;

      case 'listUsers':
        requireRole_(actor, SUPER_ROLES);
        data = listUsers_();
        break;
      case 'saveUser':
        data = saveUser_(payload, actor);
        break;
      case 'deleteUser':
        data = deleteUser_(payload, actor);
        break;
      case 'changeMyPassword':
        data = changeMyPassword_(payload, actor, token);
        break;

      default:
        throw new Error('Action POST tidak dikenali: ' + action);
    }

    return jsonOutput_({ ok: true, data: data });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}
