import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

import { APP_CONFIG } from '../src/config/app.config.js';
import { JENJANG_LIST, getJenjangConfig, normalizeJenjangId } from '../src/config/jenjang.config.js';
import { GRADIENT_THEMES } from '../src/config/themes.config.js';
import { STANDARD_SUBJECTS, getSubjectsForJenjang, createDefaultSchedulesSeed } from '../src/config/subjects.config.js';
import { STANDARD_ROOMS, getAvailableRooms } from '../src/config/rooms.config.js';
import { STANDARD_ROMBELS, normalizeRombelName, getMergedRombelList } from '../src/config/rombels.config.js';
import { runDemoAction } from '../src/services/demoEngine.js';
import {
  generateExamNumbersAndRooms,
  generateExamNumbers,
  assignExamRooms,
  distributeStudentsAntiAdjacent,
  evaluateSeatingAdjacency,
  formatExamNumber,
  extractClassGradeRank
} from '../src/services/studentService.js';
import {
  findSupervisorConflicts,
  isValidGasWebAppUrl,
  isValidNisn,
  normalizeStudentName,
  sanitizeImageDataUrl,
  safeImageAttr
} from '../src/utils/validators.js';
import {
  studentsToCsv,
  parseCsvStudents,
  buildStudentTemplateCsv,
  buildStudentTemplateXlsxBytes,
  studentsToXlsxBytes,
  mapMatrixToStudents
} from '../src/utils/csvExcel.js';
import {
  buildRulesTemplateXlsx,
  parseRulesMatrix,
  buildSchedulesTemplateXlsx,
  parseSchedulesMatrix,
  buildSupervisorsTemplateXlsx,
  parseSupervisorsMatrix,
  buildSupervisorSchedulesTemplateXlsx,
  parseSupervisorSchedulesMatrix
} from '../src/utils/examImportExport.js';
import { parseXlsxBuffer, normalizeExcelDate, normalizeExcelTime } from '../src/utils/xlsxHelper.js';
import { generateQrMatrix, renderQrSvg } from '../src/utils/qrcode.js';
import { renderSidebar } from '../src/components/Sidebar.js';
import { renderLandingPage } from '../src/pages/LandingPage.js';
import { renderAdminLayout } from '../src/pages/AdminLayout.js';
import { renderStudentsPage } from '../src/pages/StudentsPage.js';
import { renderPrintCardsPage } from '../src/pages/PrintCardsPage.js';
import { renderExamSetupPage } from '../src/pages/ExamSetupPage.js';
import { renderExamNumberingTab } from '../src/pages/print/ExamNumberingTab.js';
import { renderRoomDistributionTab } from '../src/pages/print/RoomDistributionTab.js';
import { renderCardsPrintPayload, renderPrintOutputTab } from '../src/pages/print/PrintOutputTab.js';
import { renderSeatingTab } from '../src/pages/exam/SeatingTab.js';
import { renderAttendanceTab } from '../src/pages/exam/AttendanceTab.js';
import { renderMinutesTab, renderBeritaAcaraDocHtml } from '../src/pages/exam/MinutesTab.js';
import { renderSupervisorAttendanceTab, renderSupervisorAttendanceSheetHtml } from '../src/pages/exam/SupervisorAttendanceTab.js';
import { renderCardFront, renderCardBack } from '../src/components/ExamCardRenderer.js';
import {
  resolveSignerTitle,
  formatDateIndo,
  sanitizeSpreadsheetCell,
  numberToIndonesianWords,
  getDatePartsIndo
} from '../src/utils/dom.js';
import { appStore } from '../src/store/appStore.js';

test('Konfigurasi tema menyediakan tepat 3 pilihan warna gradien & branding resmi SiapUjian terpasang', () => {
  assert.equal(APP_CONFIG.APP_NAME, 'SiapUjian');
  assert.equal(GRADIENT_THEMES.length, 3);
  GRADIENT_THEMES.forEach(t => {
    assert.ok(t.id);
    assert.ok(t.gradientCss.includes('linear-gradient'));
  });
});

test('Konfigurasi jenjang hanya mencakup SD, SMP, dan SLTA (SMA/MA & SMK/MAK) tanpa PAUD atau PT', () => {
  const ids = JENJANG_LIST.map(j => j.id);
  assert.deepEqual(ids, ['SD', 'SMP', 'SMA', 'SMK']);
  assert.ok(!ids.includes('PAUD'));
  assert.ok(!ids.includes('PT'));

  assert.equal(getJenjangConfig('SD').showJurusan, false);
  assert.equal(getJenjangConfig('SMP').showJurusan, false);
  assert.equal(getJenjangConfig('SMA').showJurusan, true);
  assert.equal(getJenjangConfig('SMK').jurusanLabel, 'Kompetensi Keahlian');
  assert.equal(normalizeJenjangId('PAUD'), 'SMA');
  assert.equal(normalizeJenjangId('PT'), 'SMA');
  assert.equal(normalizeJenjangId('SLTA'), 'SMA');
  assert.equal(normalizeJenjangId('MTs'), 'SMP');
});

test('Spesifikasi crop manual sesuai rasio 1:1 untuk logo, 3:4 pas foto hemat kuota Sheets, dan lanskap 8,5x5,5 cm untuk kartu', () => {
  assert.equal(APP_CONFIG.CROP_SPECS.logoInstansi.aspectRatio, 1);
  assert.equal(APP_CONFIG.CROP_SPECS.logoSekolah.aspectRatio, 1);
  assert.equal(APP_CONFIG.CROP_SPECS.studentPhoto.aspectRatio, 3 / 4);
  assert.ok(APP_CONFIG.MAX_STUDENT_PHOTO_LENGTH < 50000);

  const expectedCardRatio = 8.5 / 5.5;
  assert.ok(Math.abs(APP_CONFIG.CROP_SPECS.cardBgFront.aspectRatio - expectedCardRatio) < 1e-6);
  assert.ok(Math.abs(APP_CONFIG.CROP_SPECS.cardBgBack.aspectRatio - expectedCardRatio) < 1e-6);
  assert.ok(APP_CONFIG.CROP_SPECS.cardBgFront.outputWidth > APP_CONFIG.CROP_SPECS.cardBgFront.outputHeight);
});

test('Single Source of Truth (SSOT): Denah kursi, Kartu Ujian, Daftar Hadir & Status Nonaktif sinkron 100% dari data Students', async () => {
  await runDemoAction('resetDemoData');
  const loginRes = await runDemoAction('login', { username: 'admin', password: 'admin123' });
  const initialBoot = await runDemoAction('getAdminBootstrap', {}, loginRes.token);
  assert.equal(initialBoot.students.length, 0);

  const importedList = await runDemoAction('importStudents', {
    mode: 'replace',
    students: [
      { nisn: '0091112201', nama: 'ANDI SAPUTRA', jk: 'L', kelas: 'XII-M1', tingkat: 'Kelas 12', jenjang: 'SMA', status: 'Aktif' },
      { nisn: '0091112202', nama: 'BUDI SANTOSO', jk: 'L', kelas: 'X-M1', tingkat: 'Kelas 10', jenjang: 'SMA', status: 'Aktif' }
    ]
  }, loginRes.token);

  // Pilih dua siswa dan tempatkan ke Ruang 1 kursi 1 dan kursi 2
  const s1 = { ...importedList[0], noPeserta: 'SAS-2027-1-001', ruang: 'Ruang 1', noKursi: '1', sesi: '1' };
  const s2 = { ...importedList[1], noPeserta: 'SAS-2027-1-002', ruang: 'Ruang 1', noKursi: '2', sesi: '1' };
  const boot = await runDemoAction('getAdminBootstrap', {}, loginRes.token);
  await runDemoAction('bulkUpdateStudents', { students: [s1, s2] }, loginRes.token);

  // Simpan pertukaran kursi di Denah (s1 -> Meja 8, s2 -> Meja 3)
  const seatRes = await runDemoAction('saveSeating', {
    ruang: 'Ruang 1',
    namaRuang: 'Ruang 1 Utama',
    rows: 5,
    cols: 4,
    assignments: { '8': s1.id, '3': s2.id }
  }, loginRes.token);

  const updatedS1 = seatRes.students.find(x => x.id === s1.id);
  const updatedS2 = seatRes.students.find(x => x.id === s2.id);
  assert.equal(updatedS1.noKursi, '8');
  assert.equal(updatedS2.noKursi, '3');

  // Pastikan CardFront & AttendanceTab langsung menampilkan kursi 8 dan 3 dari data Students
  const cardFrontS1 = renderCardFront(updatedS1, boot.settings, boot.assets);
  assert.ok(cardFrontS1.includes('Kursi 8'));
  const attHtml = renderAttendanceTab({
    ...appStore.getState(),
    user: boot.user,
    students: seatRes.students,
    exam: { ...boot.exam, seating: seatRes.seating }
  });
  assert.ok(attHtml.includes('Meja #3'));
  assert.ok(attHtml.includes('Meja #8'));

  // Nonaktifkan s1 -> harus melepaskan nomor peserta, ruang, kursi
  const afterDeactivate = await runDemoAction('saveStudent', {
    ...updatedS1,
    status: 'Nonaktif'
  }, loginRes.token);
  const deactivatedS1 = afterDeactivate.find(x => x.id === s1.id);
  assert.equal(deactivatedS1.noPeserta, '');
  assert.equal(deactivatedS1.ruang, '');
  assert.equal(deactivatedS1.noKursi, '');
});

test('Keamanan RBAC, Session Revocation, Rate-Limiting Login, dan Validasi Input di DemoEngine', async () => {
  await runDemoAction('resetDemoData');

  const adminLogin = await runDemoAction('login', { username: 'admin', password: 'admin123' });
  const opLogin = await runDemoAction('login', { username: 'operator', password: 'operator123' });

  // Buat akun Panitia (read-only & cetak)
  await runDemoAction('saveUser', {
    username: 'panitia_uji',
    name: 'Panitia Uji',
    role: 'Panitia',
    password: 'password123',
    active: true
  }, adminLogin.token);
  const panitiaLogin = await runDemoAction('login', { username: 'panitia_uji', password: 'password123' });

  // Operator & Panitia dilarang kelola akun / ubah pengaturan sekolah
  await assert.rejects(
    () => runDemoAction('saveUser', { username: 'hacker', name: 'Hacker', role: 'Super Admin', password: 'password123' }, opLogin.token),
    /FORBIDDEN/
  );
  await assert.rejects(
    () => runDemoAction('listUsers', {}, opLogin.token),
    /FORBIDDEN/
  );
  await assert.rejects(
    () => runDemoAction('saveSettings', { namaSekolah: 'Hacked' }, opLogin.token),
    /FORBIDDEN/
  );
  await assert.rejects(
    () => runDemoAction('saveStudent', { nama: 'Siti', nisn: '0099887766' }, panitiaLogin.token),
    /FORBIDDEN/
  );

  // Token palsu / substring id tidak boleh lolos (fix bug token.includes)
  await assert.rejects(
    () => runDemoAction('getAdminBootstrap', {}, 'demo_usr_admin_1_fake'),
    /UNAUTHORIZED/
  );

  // Pencabutan sesi saat akun dinonaktifkan oleh Super Admin
  const usersList = await runDemoAction('listUsers', {}, adminLogin.token);
  const panitiaUser = usersList.find(u => u.username === 'panitia_uji');
  await runDemoAction('saveUser', {
    id: panitiaUser.id,
    username: panitiaUser.username,
    name: panitiaUser.name,
    role: 'Panitia',
    active: false
  }, adminLogin.token);
  await assert.rejects(
    () => runDemoAction('getAdminBootstrap', {}, panitiaLogin.token),
    /UNAUTHORIZED/
  );

  // Menolak gambar berbahaya (XSS Data URL / URL eksternal)
  await assert.rejects(
    () => runDemoAction('saveAsset', { assetKey: 'logoInstansi', dataUrl: 'javascript:alert(1)' }, adminLogin.token),
    /Format logoInstansi tidak valid/
  );
  assert.equal(safeImageAttr('x" onerror="alert(1)'), '');
  assert.equal(safeImageAttr('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(sanitizeImageDataUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');

  // Rate limiting brute-force login (5x gagal berturut-turut)
  for (let i = 0; i < 5; i++) {
    await assert.rejects(() => runDemoAction('login', { username: 'operator', password: 'salah_password' }), /tidak sesuai/);
  }
  await assert.rejects(
    () => runDemoAction('login', { username: 'operator', password: 'operator123' }),
    /Terlalu banyak percobaan login gagal/
  );
});

test('Proteksi Mass Assignment impor Excel, CSV multiline, dan CSV Formula Injection', async () => {
  const maliciousMatrix = [
    ['Nama Lengkap', 'NISN', 'Kelas', 'foto', 'noPeserta', 'ruang', 'id'],
    ['=CMD("calc")', '0081234501', '6A', 'x" onerror="alert(1)', 'HACK-01', 'Ruang 99', 'usr_admin_1']
  ];
  const mapped = mapMatrixToStudents(maliciousMatrix, 'SD');
  assert.equal(mapped.errors.length, 0);
  const imported = mapped.students[0];
  assert.equal(imported.foto, undefined);
  assert.equal(imported.noPeserta, undefined);
  assert.equal(imported.ruang, undefined);
  assert.equal(imported.id, undefined);
  assert.equal(imported.jenjang, 'SD');

  // Formula injection dinetralkan saat ekspor CSV/Excel
  assert.equal(sanitizeSpreadsheetCell('=1+1'), "'=1+1");
  assert.equal(sanitizeSpreadsheetCell('+SUM(A1)'), "'+SUM(A1)");
  const csvOut = studentsToCsv([{ nama: '=HYPERLINK("http://evil")', nisn: '0081234501', kelas: '6A' }]);
  assert.ok(csvOut.includes("'=HYPERLINK"));

  // CSV multiline di dalam tanda kutip tetap terbaca 1 baris data
  const multilineCsv = 'NISN;Nama Lengkap;Tempat Lahir;Kelas\n0081234501;"BUDI\nSANTOSO";Jakarta;6A';
  const parsed = parseCsvStudents(multilineCsv, 'SD');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].nama, 'BUDI SANTOSO');
});

test('Generator nomor peserta format STS/SAS/SAT-TAHUN-SEMESTER-URUT mendukung 2 pilihan (Abjad A-Z & Kelas Tertinggi)', () => {
  assert.equal(formatExamNumber('SAS', '2027', '2', 3), 'SAS-2027-2-003');
  assert.equal(formatExamNumber('STS', '2027', '1', 45), 'STS-2027-1-045');
  assert.equal(formatExamNumber('SAT', '2027', '2', 1005), 'SAT-2027-2-1005');

  assert.equal(extractClassGradeRank('XII-1'), 12);
  assert.equal(extractClassGradeRank('XI-2'), 11);
  assert.equal(extractClassGradeRank('X-3'), 10);
  assert.equal(extractClassGradeRank('6A', 'Kelas 6'), 6);
  assert.equal(extractClassGradeRank('9B', 'Kelas 9'), 9);

  const sample = [
    { id: 's1', nama: 'ZAINAL ABIDIN', kelas: 'XII-1', status: 'Aktif' },
    { id: 's2', nama: 'ANI WIJAYA', kelas: 'XII-2', status: 'Aktif' },
    { id: 's3', nama: 'BUDI SANTOSO', kelas: 'XII-1', status: 'Aktif' },
    { id: 's4', nama: 'CANDRA DEWI', kelas: 'XI-1', status: 'Aktif' },
    { id: 's5', nama: 'NONAKTIF USER', kelas: 'XII-1', status: 'Nonaktif' }
  ];

  const byHighestClass = generateExamNumbersAndRooms(sample, {
    mode: 'kelas-tertinggi',
    examCode: 'SAS',
    examYear: '2027',
    semester: '2',
    startNumber: 1,
    capacityPerRoom: 2,
    sesi: '1'
  });
  const activeOnly = byHighestClass.filter(s => s.status !== 'Nonaktif');
  assert.deepEqual(activeOnly.map(s => s.id), ['s3', 's1', 's2', 's4']);
  assert.deepEqual(activeOnly.map(s => s.noPeserta), [
    'SAS-2027-2-001',
    'SAS-2027-2-002',
    'SAS-2027-2-003',
    'SAS-2027-2-004'
  ]);
  assert.equal(byHighestClass.find(s => s.id === 's5').noPeserta, '');

  const byAlpha = generateExamNumbersAndRooms(sample, {
    mode: 'per-abjad',
    examCode: 'SAT',
    examYear: '2027',
    semester: '2',
    startNumber: 1,
    capacityPerRoom: 20
  }).filter(s => s.status !== 'Nonaktif');
  assert.deepEqual(byAlpha.map(s => s.nama), ['ANI WIJAYA', 'BUDI SANTOSO', 'CANDRA DEWI', 'ZAINAL ABIDIN']);
});

test('Deteksi bentrok jadwal pengawas menangkap pengawas ganda maupun ruang ganda + deduplikasi import jadwal', async () => {
  const conflicts = findSupervisorConflicts([
    { id: 'a', tanggal: '2026-12-07', jamMulai: '07:30:00', jamSelesai: '09:30:00', sesi: '1', ruang: 'Ruang 1', pengawas1Id: 'p1' },
    { id: 'b', tanggal: '2026-12-07', jamMulai: '08:00', jamSelesai: '10:00', sesi: '1', ruang: 'Ruang 2', pengawas1Id: 'p1' },
    { id: 'c', tanggal: '2026-12-07', jamMulai: '08:00', jamSelesai: '10:00', sesi: '1', ruang: 'Ruang 1', pengawas1Id: 'p2' }
  ]);
  assert.ok(conflicts.a && conflicts.a.some(m => m.includes('Bentrok pengawas')));
  assert.ok(conflicts.a && conflicts.a.some(m => m.includes('dijadwalkan ganda')));
  assert.ok(conflicts.b && conflicts.b.length > 0);
  assert.ok(conflicts.c && conflicts.c.some(m => m.includes('dijadwalkan ganda')));

  await runDemoAction('resetDemoData');
  const loginRes = await runDemoAction('login', { username: 'admin', password: 'admin123' });
  const before = (await runDemoAction('getAdminBootstrap', {}, loginRes.token)).exam.schedules.length;
  const dupImport = await runDemoAction('importSchedules', {
    mode: 'merge',
    items: [{ hari: 'Senin', tanggal: '2026-12-07', jamMulai: '07:30', jamSelesai: '09:30', sesi: '1', mataPelajaran: 'Bahasa Indonesia', tingkat: 'Semua' }]
  }, loginRes.token);
  assert.equal(dupImport.length, before, 'Import ulang mapel yang sama tidak boleh menggandakan baris');
});

test('Template Excel (.xlsx), export, import, dan format tanggal Indonesia bebas geser timezone', async () => {
  assert.equal(isValidNisn('0081234501'), true);
  assert.equal(isValidNisn('81234501'), false);
  assert.equal(normalizeStudentName('  ahmad fauzi  '), 'AHMAD FAUZI');
  assert.equal(formatDateIndo('2009-05-14'), '14 Mei 2009');

  const xlsxBytes = buildStudentTemplateXlsxBytes('SD');
  const matrix = await parseXlsxBuffer(xlsxBytes.buffer.slice(xlsxBytes.byteOffset, xlsxBytes.byteOffset + xlsxBytes.byteLength));
  assert.equal(matrix.length, 3);
  assert.equal(matrix[1][2], '0081234501');

  const mapped = mapMatrixToStudents(matrix, 'SD');
  assert.equal(mapped.errors.length, 0);
  assert.equal(mapped.students[0].kelas, '6A');

  const exportBytes = studentsToXlsxBytes(mapped.students);
  const exportedMatrix = await parseXlsxBuffer(exportBytes.buffer.slice(exportBytes.byteOffset, exportBytes.byteOffset + exportBytes.byteLength));
  assert.equal(exportedMatrix[1][3], '0081234501');

  const template = buildStudentTemplateCsv('SMP');
  const parsed = parseCsvStudents(template, 'SMP');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].kelas, '9A');
});

test('QR Code generator & Validator URL Google Apps Script ketat (hanya /exec tanpa query injection)', () => {
  const matrix = generateQrMatrix('SAS-2027-2-001|0081234501|AHMAD FAUZI|XII-M1|Ruang 1');
  assert.ok(matrix.length >= 21);
  assert.equal(matrix.length, matrix[0].length);
  const svg = renderQrSvg('SAS-2027-2-001');
  assert.ok(svg.startsWith('<svg ') && svg.includes('<path d="'));

  assert.equal(isValidGasWebAppUrl(''), true);
  assert.equal(isValidGasWebAppUrl('https://script.google.com/macros/s/AKfycbx123_abc/exec'), true);
  assert.equal(isValidGasWebAppUrl('https://script.google.com/macros/s/AKfycbx123/exec?evil=1'), false);
  assert.equal(isValidGasWebAppUrl('https://example.com/fake'), false);
});

test('File backend Google Apps Script tunggal (Code.gs) valid V8 & memuat keamanan RBAC + SSOT', () => {
  const gasDir = path.resolve('backend-gas');
  const files = fs.readdirSync(gasDir).filter(f => f.endsWith('.gs'));
  assert.deepEqual(files, ['Code.gs']);
  const code = fs.readFileSync(path.join(gasDir, 'Code.gs'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(code, { filename: 'Code.gs' }), 'Sintaks error di Code.gs');
  ['setupDatabase', 'doGet', 'doPost', 'login_', 'requireAuth_', 'requireRole_', 'revokeUserSessions_', 'sanitizeImageDataUrl_', 'saveStudent_', 'saveAsset_', 'syncSpreadsheetViews_'].forEach(fn => {
    assert.ok(code.includes(`function ${fn}(`), `Fungsi ${fn} harus ada di Code.gs`);
  });
  assert.ok(!code.includes('pinUjian'), 'Kolom mati pinUjian harus sudah dibersihkan dari skema');
  assert.ok(code.includes("VALID_JENJANG = ['SD', 'SMP', 'SMA', 'SMK']"));
  assert.ok(code.includes('PASSWORD_ITERATIONS: 2500'));
});

test('Seluruh halaman UI bebas tombol tumpang tindih, paginasi A4 berjalan, dan kartu merender sesuai SSOT', async () => {
  await runDemoAction('resetDemoData');
  const loginRes = await runDemoAction('login', { username: 'admin', password: 'admin123' });
  const emptyBoot = await runDemoAction('getAdminBootstrap', {}, loginRes.token);
  assert.equal(emptyBoot.students.length, 0);

  const sampleSeed = Array.from({ length: 10 }, (_, idx) => ({
    nisn: `00988776${String(idx + 1).padStart(2, '0')}`,
    nama: `SISWA UJI ${idx + 1}`,
    jk: idx % 2 === 0 ? 'L' : 'P',
    kelas: idx < 5 ? 'X-M1' : 'XII-M1',
    tingkat: idx < 5 ? 'Kelas 10' : 'Kelas 12',
    jenjang: 'SMA',
    status: 'Aktif'
  }));
  const importedStudents = await runDemoAction('importStudents', { mode: 'replace', students: sampleSeed }, loginRes.token);
  await runDemoAction('saveExamRooms', {
    assignments: importedStudents.map((s, idx) => ({ id: s.id, ruang: 'Ruang 1', noKursi: String(idx + 1), sesi: '1' })),
    seatingConfigs: [{ ruang: 'Ruang 1', namaRuang: 'Ruang 1', rows: 5, cols: 4 }],
    replaceSeating: true
  }, loginRes.token);
  const boot = await runDemoAction('getAdminBootstrap', {}, loginRes.token);

  const baseState = {
    ...appStore.getState(),
    token: loginRes.token,
    user: boot.user,
    settings: boot.settings,
    assets: boot.assets,
    students: boot.students,
    exam: boot.exam,
    users: boot.users
  };

  // LandingPage dalam mode GAS tidak membocorkan password default
  const gasLanding = renderLandingPage({ ...baseState, mode: 'gas', gasUrl: 'https://script.google.com/macros/s/AKfycbx123/exec' });
  assert.ok(!gasLanding.includes('admin123'));
  assert.ok(!gasLanding.includes('landing-gas-btn'));

  // Kelola Siswa bersih dari kolom Penempatan Ujian, tombol sinkronisasi duplikat & tidak ada rombel hantu (0)
  const studentsHtml = renderStudentsPage(baseState);
  assert.ok(!studentsHtml.includes('std-sync-sheet-btn'));
  assert.ok(!studentsHtml.includes('std-load-starter-btn'));
  assert.ok(!studentsHtml.includes('<th>Penempatan Ujian</th>'));
  assert.ok(studentsHtml.includes('X-M1 (5)'));
  assert.ok(!studentsHtml.includes('XI-M1 (0)'));

  // Sidebar memakai label "Kartu & Nomor" & halaman Kartu & Nomor memiliki 3 tab
  const sidebarHtml = renderSidebar(baseState, false);
  assert.ok(sidebarHtml.includes('Kartu &amp; Nomor') || sidebarHtml.includes('Kartu & Nomor'));
  assert.ok(!sidebarHtml.includes('>Cetak Kartu<'));

  const printPageHtml = renderPrintCardsPage(baseState);
  assert.ok(printPageHtml.includes('1. Penomoran Ujian'));
  assert.ok(printPageHtml.includes('2. Pembagian Ruang'));
  assert.ok(printPageHtml.includes('3. Pratinjau & Cetak Kartu'));

  // Tab 1 Penomoran Ujian: kolom tepat & tidak ada banner besar "Terapkan ke ... Siswa"
  const numberingHtml = renderExamNumberingTab({ ...baseState, examArchives: [] });
  assert.ok(numberingHtml.includes('id="num-generate-btn"'));
  assert.ok(numberingHtml.includes('id="num-save-btn"'));
  assert.ok(numberingHtml.includes('id="num-reset-btn"'));
  assert.ok(numberingHtml.includes('id="num-sort-mode"'));
  assert.ok(numberingHtml.includes('id="num-class-order"'));
  assert.ok(numberingHtml.includes('<th>Nama Siswa</th>'));
  assert.ok(numberingHtml.includes('<th>NISN</th>'));
  assert.ok(numberingHtml.includes('<th>Jenis Kelamin</th>'));
  assert.ok(numberingHtml.includes('<th>Kelas</th>'));
  assert.ok(numberingHtml.includes('<th>Nomor Ujian</th>'));
  assert.ok(!numberingHtml.includes('Lanjut Cetak Kartu'));
  assert.ok(!numberingHtml.includes('Pengaturan Otomatis Nomor Peserta'));

  // Tab 2 Pembagian Ruang: punya sub-tombol Generate Ruang & Generate Denah Duduk serta opsi Acak Rombel Anti-Berdekatan
  const roomTabHtml = renderRoomDistributionTab({ ...baseState, roomSubTab: 'generate-ruang' });
  assert.ok(roomTabHtml.includes('data-subtab="generate-ruang"'));
  assert.ok(roomTabHtml.includes('data-subtab="generate-denah"'));
  assert.ok(roomTabHtml.includes('Acak Kelas Berdasarkan Rombel (Anti-Berdekatan)'));
  assert.ok(roomTabHtml.includes('Acak Anti-Berdekatan Tingkat Kelas (Pisah X, XI, XII)'));
  assert.ok(roomTabHtml.includes('id="room-generate-btn"'));
  assert.ok(roomTabHtml.includes('id="room-save-btn"'));
  assert.ok(roomTabHtml.includes('<th>Nomor Ujian</th>'));
  assert.ok(roomTabHtml.includes('<th>Ruang</th>'));
  assert.ok(roomTabHtml.includes('<th>Nomor Kursi</th>'));
  assert.ok(roomTabHtml.includes('<th>Sesi</th>'));

  const denahSubHtml = renderRoomDistributionTab({ ...baseState, roomSubTab: 'generate-denah' });
  assert.ok(denahSubHtml.includes('Denah Tempat Duduk Ruang Ujian'));

  // Menu Atur Ujian memiliki 6 tab (termasuk Daftar Hadir Pengawas & Berita Acara, tanpa tab Jadwal Pengawas Otomatis / Denah Tempat Duduk)
  const examSetupHtml = renderExamSetupPage(baseState);
  assert.equal((examSetupHtml.match(/data-exam-tab=/g) || []).length, 6);
  assert.ok(examSetupHtml.includes('data-exam-tab="jadwal-pengawas"'));
  assert.ok(examSetupHtml.includes('data-exam-tab="daftar-hadir-pengawas"'));
  assert.ok(examSetupHtml.includes('data-exam-tab="berita-acara"'));
  assert.ok(!examSetupHtml.includes('Jadwal Pengawas Otomatis'));
  assert.ok(!examSetupHtml.includes('data-exam-tab="data-pengawas"'));
  assert.ok(!examSetupHtml.includes('data-exam-tab="denah-tempat-duduk"'));

  const seatingHtml = renderSeatingTab(baseState);
  assert.ok(!seatingHtml.includes('seat-spread-all-btn'));
  assert.ok(!seatingHtml.includes('seat-import-btn'));
  assert.ok(seatingHtml.includes('id="seat-auto-jenjang-btn"'));
  assert.ok(seatingHtml.includes('seat-conflict'));

  // Daftar Hadir otomatis menarik pengawas Ruang 1 dari Jadwal Pengawas & tidak punya tombol import membingungkan
  const attHtml = renderAttendanceTab(baseState);
  assert.ok(!attHtml.includes('att-import-btn'));
  assert.ok(attHtml.includes('Budi Santoso, S.Pd.'));

  // Paginasi A4 cetak kartu: 8/A4, 4/A4 duplex, dan 10/A4 (front-10 & back-10)
  const printOutHtml = renderPrintOutputTab(baseState);
  assert.ok(printOutHtml.includes('value="front-10"'));
  assert.ok(printOutHtml.includes('value="back-10"'));
  assert.ok(printOutHtml.includes('10 Kartu per Lembar A4'));

  const nineStudents = boot.students.slice(0, 9);
  const frontPayload = renderCardsPrintPayload(nineStudents, 'front', boot.settings, boot.assets, boot.exam);
  assert.equal((frontPayload.match(/class="print-sheet"/g) || []).length, 2);
  const duplexPayload = renderCardsPrintPayload(nineStudents, 'duplex', boot.settings, boot.assets, boot.exam);
  assert.equal((duplexPayload.match(/class="print-sheet"/g) || []).length, 3);

  const twentyFive = Array.from({ length: 25 }, (_, i) => ({
    ...boot.students[0],
    id: `p_${i}`,
    noPeserta: `SAS-2026-1-${String(i + 1).padStart(3, '0')}`
  }));
  const tenFrontPayload = renderCardsPrintPayload(twentyFive, 'front-10', boot.settings, boot.assets, boot.exam);
  assert.equal((tenFrontPayload.match(/class="print-sheet print-sheet-cards-10"/g) || []).length, 3);
  assert.ok(tenFrontPayload.includes('print-cards-grid-10'));
  const tenBackPayload = renderCardsPrintPayload(twentyFive, 'back-10', boot.settings, boot.assets, boot.exam);
  assert.equal((tenBackPayload.match(/class="print-sheet print-sheet-cards-10"/g) || []).length, 3);
  assert.ok(tenBackPayload.includes('exam-card-back'));
  const printCss = fs.readFileSync(path.resolve('src/styles/print.css'), 'utf8');
  assert.ok(printCss.includes('.print-cards-grid-10'));

  // Rombel SD tidak memunculkan chip SMA (X-M1..XII-M2)
  const sdRombels = getMergedRombelList([{ kelas: '6A' }, { kelas: '6B' }], 'SD');
  assert.deepEqual(sdRombels, ['6A', '6B']);
  assert.ok(getSubjectsForJenjang('SD').includes('IPAS'));
  assert.ok(getSubjectsForJenjang('SMP').includes('Ilmu Pengetahuan Alam (IPA)'));
  assert.equal(STANDARD_SUBJECTS.length, 17);
  assert.equal(createDefaultSchedulesSeed('2026-12-06T00:00:00Z', 'SD').length, 9);

  // Kartu depan memformat tanggal lahir Indonesia & menyematkan NIP Ketua Panitia
  const frontHtml = renderCardFront({ ...boot.students[0], tanggalLahir: '2009-05-14', tempatLahir: 'Jakarta' }, boot.settings, boot.assets);
  assert.ok(frontHtml.includes('Jakarta, 14 Mei 2009'));
  assert.ok(frontHtml.includes('Ketua Panitia Ujian,'));
  assert.equal(resolveSignerTitle({ jabatanPenandatangan: 'Kepala Sekolah' }), 'Ketua Panitia Ujian');
  const backHtml = renderCardBack(boot.students[0], boot.settings, boot.assets, boot.exam);
  assert.ok(backHtml.includes('exam-card-back'));

  // Route & RBAC UI Settings tab untuk Panitia tidak menampilkan tab Tema/Kelola Akun admin
  const routes = ['dashboard', 'kelola-siswa', 'cetak-kartu', 'atur-ujian', 'pengaturan'];
  for (const route of routes) {
    const html = renderAdminLayout({ ...baseState, currentRoute: route });
    assert.ok(html.includes('admin-shell'));
  }
  const panitiaSettingsHtml = renderAdminLayout({
    ...baseState,
    user: { id: 'u9', username: 'panitia', name: 'Panitia', role: 'Panitia' },
    currentRoute: 'pengaturan',
    settingsTab: 'kelola-akun'
  });
  assert.ok(!panitiaSettingsHtml.includes('acc-add-btn'));
  assert.ok(!panitiaSettingsHtml.includes('tema-logo'));

  // Verifikasi template Atur Ujian yang tersisa tetap bisa di-parse
  const toMatrix = async (bytes) => parseXlsxBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  assert.equal(parseRulesMatrix(await toMatrix(buildRulesTemplateXlsx())).errors.length, 0);
  assert.equal(parseSchedulesMatrix(await toMatrix(buildSchedulesTemplateXlsx())).errors.length, 0);
  const supRes = parseSupervisorsMatrix(await toMatrix(buildSupervisorsTemplateXlsx()));
  assert.equal(supRes.errors.length, 0);
  assert.equal(parseSupervisorSchedulesMatrix(await toMatrix(buildSupervisorSchedulesTemplateXlsx()), supRes.items).errors.length, 0);
  assert.equal(normalizeExcelDate('46363'), '2026-12-07');
  assert.equal(normalizeExcelTime('0.3125'), '07:30');
  assert.ok(STANDARD_ROOMS.length === 6 && getAvailableRooms([{ ruang: 'Ruang 1' }], [{ ruang: 'Lab IPA' }]).includes('Lab IPA'));
});

test('Database siswa bersih dari seed dummy (100% bersumber dari Spreadsheet) & sebar anti-berdekatan berjalan optimal', () => {
  assert.deepEqual(STANDARD_ROMBELS, ['X-M1', 'X-M2', 'XI-M1', 'XI-M2', 'XII-M1', 'XII-M2']);
  assert.equal(normalizeRombelName('X M1'), 'X-M1');
  assert.equal(fs.existsSync(path.resolve('src/config/studentsSeed.config.js')), false);
  assert.deepEqual(getMergedRombelList([], 'SMA'), []);

  const gasCode = fs.readFileSync(path.resolve('backend-gas/Code.gs'), 'utf8');
  assert.equal(gasCode.includes('getStarterStudentsSeed_'), false);

  const syntheticStudents = [];
  ['X-M1', 'X-M2', 'XI-M2', 'XII-M1', 'XII-M2'].forEach((kelas, cIdx) => {
    for (let i = 0; i < 20; i++) {
      syntheticStudents.push({
        id: `s_${cIdx}_${i}`,
        nama: `PESERTA ${cIdx}_${i}`,
        kelas,
        status: 'Aktif'
      });
    }
  });
  const distAll = distributeStudentsAntiAdjacent(syntheticStudents, { roomNames: STANDARD_ROOMS, cols: 4, sesi: '1' });
  assert.equal(distAll.updatedStudents.length, 100);
  assert.equal(distAll.adjacentOrthoConflicts, 0);
});

test('Simulasi eksekusi end-to-end backend Code.gs: setupDatabase, RBAC, Rate-Limit, XSS Asset & SSOT Denah', () => {
  const sheetsMap = new Map();
  const makeRange = (grid, r, c, nr, nc) => ({
    setValues(vals) {
      for (let i = 0; i < nr; i++) {
        if (!grid[r - 1 + i]) grid[r - 1 + i] = [];
        for (let j = 0; j < nc; j++) {
          grid[r - 1 + i][c - 1 + j] = vals[i][j] ?? '';
        }
      }
      return this;
    },
    getDisplayValues() {
      const out = [];
      for (let i = 0; i < nr; i++) {
        const row = grid[r - 1 + i] || [];
        out.push(Array.from({ length: nc }, (_, j) => String(row[c - 1 + j] ?? '')));
      }
      return out;
    },
    clearContent() {
      for (let i = 0; i < nr; i++) {
        if (grid[r - 1 + i]) {
          for (let j = 0; j < nc; j++) grid[r - 1 + i][c - 1 + j] = '';
        }
      }
      return this;
    },
    setFontWeight() { return this; },
    setBackground() { return this; },
    setFontColor() { return this; },
    setNumberFormat() { return this; },
    createFilter() { return {}; }
  });

  const makeSheet = (name) => {
    const grid = [];
    return {
      _name: name,
      _grid: grid,
      getLastRow() {
        for (let i = grid.length - 1; i >= 0; i--) {
          if (grid[i] && grid[i].some(cell => cell !== '')) return i + 1;
        }
        return 0;
      },
      getLastColumn() {
        return grid[0] ? grid[0].length : 0;
      },
      getMaxRows() { return Math.max(grid.length, 100); },
      setFrozenRows() { },
      getFilter() { return null; },
      getRange(r, c, nr, nc) { return makeRange(grid, r, c, nr, nc); }
    };
  };

  const mockSpreadsheet = {
    getUrl() { return 'https://docs.google.com/spreadsheets/d/mock-id'; },
    getId() { return 'mock-id'; },
    getSheetByName(name) { return sheetsMap.get(name) || null; },
    insertSheet(name) { const s = makeSheet(name); sheetsMap.set(name, s); return s; }
  };

  const cacheStore = new Map();
  const gasCode = fs.readFileSync(path.resolve('backend-gas/Code.gs'), 'utf8');
  const sandbox = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => mockSpreadsheet,
      openById: () => mockSpreadsheet,
      create: () => mockSpreadsheet
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'mock-id', setProperty: () => { } }) },
    LockService: { getScriptLock: () => ({ waitLock: () => { }, releaseLock: () => { } }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cacheStore.get(k) || null,
        put: (k, v) => cacheStore.set(k, v),
        remove: (k) => cacheStore.delete(k)
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str)).digest())
        .map(b => (b > 127 ? b - 256 : b))
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({
        setMimeType: () => ({ _text: text })
      })
    }
  };

  vm.runInNewContext(gasCode, sandbox);
  const callPost = (action, payload = {}, token = '') => {
    const out = sandbox.doPost({ postData: { contents: JSON.stringify({ action, token, payload }) } });
    return JSON.parse(out._text);
  };

  // Ping publik tidak membocorkan spreadsheetUrl
  const ping = callPost('ping');
  assert.equal(ping.ok, true);
  assert.equal(ping.data.spreadsheetUrl, undefined);

  // Login admin default & inisialisasi database
  const loginAdmin = callPost('login', { username: 'admin', password: 'admin123' });
  assert.equal(loginAdmin.ok, true);
  assert.ok(loginAdmin.data.token);

  // Buat akun Panitia oleh Super Admin
  const savePanitia = callPost('saveUser', {
    username: 'panitia_gas',
    name: 'Panitia GAS',
    role: 'Panitia',
    password: 'password123',
    active: true
  }, loginAdmin.data.token);
  assert.equal(savePanitia.ok, true);
  const loginPanitia = callPost('login', { username: 'panitia_gas', password: 'password123' });
  assert.equal(loginPanitia.ok, true);

  // Panitia tidak boleh simpan siswa, ubah pengaturan, atau kelola akun
  assert.match(callPost('saveStudent', { nama: 'Test', nisn: '0081234501' }, loginPanitia.data.token).error, /FORBIDDEN/);
  assert.match(callPost('saveSettings', { namaSekolah: 'Hack' }, loginPanitia.data.token).error, /FORBIDDEN/);
  assert.match(callPost('listUsers', {}, loginPanitia.data.token).error, /FORBIDDEN/);

  // Tolak aset gambar XSS
  assert.match(
    callPost('saveAsset', { assetKey: 'logoSekolah', dataUrl: 'javascript:alert(1)' }, loginAdmin.data.token).error,
    /Format logoSekolah tidak valid/
  );

  // Database Spreadsheet baru dimulai kosong tanpa data dummy siswa
  const emptyBoot = callPost('getAdminBootstrap', {}, loginAdmin.data.token);
  assert.equal(emptyBoot.data.students.length, 0);

  // Simulasikan pengisian baris siswa langsung di sheet "Students" pada Google Spreadsheet (tanpa kolom id/status/sesi)
  const studentSheet = sheetsMap.get('Students');
  const sheetHeaders = studentSheet.getRange(1, 1, 1, 19).getDisplayValues()[0];
  const makeSheetRow = (nisn, nama, jk, kelas) => sheetHeaders.map(h => {
    if (h === 'nisn') return nisn;
    if (h === 'nama') return nama;
    if (h === 'jk') return jk;
    if (h === 'kelas') return kelas;
    return '';
  });
  studentSheet.getRange(2, 1, 2, sheetHeaders.length).setValues([
    makeSheetRow('0091000001', 'anisa putri', 'p', 'X M1'),
    makeSheetRow('0091000002', 'budi santoso', 'L', 'XII M1')
  ]);

  // SSOT Denah: getAdminBootstrap otomatis membaca langsung dari sheet Students, melengkapi ID & normalisasi
  const boot = callPost('getAdminBootstrap', {}, loginAdmin.data.token);
  assert.equal(boot.data.students.length, 2);
  assert.ok(boot.data.students[0].id);
  assert.equal(boot.data.students[0].nama, 'ANISA PUTRI');
  assert.equal(boot.data.students[0].kelas, 'X-M1');
  assert.equal(boot.data.students[0].status, 'Aktif');
  const firstStudent = boot.data.students[0];
  const secondStudent = boot.data.students[1];
  const bulk = callPost('bulkUpdateStudents', {
    students: [
      { id: firstStudent.id, noPeserta: 'SAS-2026-1-001', ruang: 'Ruang 1', noKursi: '1', sesi: '1' },
      { id: secondStudent.id, noPeserta: 'SAS-2026-1-002', ruang: 'Ruang 1', noKursi: '2', sesi: '1' }
    ]
  }, loginAdmin.data.token);
  assert.equal(bulk.ok, true);

  const seatingSave = callPost('saveSeating', {
    ruang: 'Ruang 1',
    namaRuang: 'Ruang 1',
    rows: 5,
    cols: 4,
    assignments: { '7': firstStudent.id, '4': secondStudent.id }
  }, loginAdmin.data.token);
  assert.equal(seatingSave.ok, true);
  assert.equal(seatingSave.data.students.find(s => s.id === firstStudent.id).noKursi, '7');
  assert.equal(seatingSave.data.students.find(s => s.id === secondStudent.id).noKursi, '4');

  // Arsip multi-periode (ArsipUjian): simpan SAS 2026, buat baru SAT 2027 tanpa menimpa SAS 2026, lalu timpa SAS 2026 saat simpan periode sama
  const save2026 = callPost('saveExamNumbering', {
    examCode: 'SAS',
    examYear: '2026',
    semester: '1',
    sortMode: 'per-kelas',
    classOrder: 'asc',
    startNumber: 1,
    entries: [
      { id: firstStudent.id, noPeserta: 'SAS-2026-1-001' },
      { id: secondStudent.id, noPeserta: 'SAS-2026-1-002' }
    ]
  }, loginAdmin.data.token);
  assert.equal(save2026.ok, true);
  assert.equal(save2026.data.examArchives.length, 1);

  const save2027 = callPost('saveExamNumbering', {
    examCode: 'SAT',
    examYear: '2027',
    semester: '2',
    sortMode: 'per-abjad',
    classOrder: 'desc',
    startNumber: 101,
    entries: [
      { id: secondStudent.id, noPeserta: 'SAT-2027-2-101' },
      { id: firstStudent.id, noPeserta: 'SAT-2027-2-102' }
    ]
  }, loginAdmin.data.token);
  assert.equal(save2027.ok, true);
  assert.equal(save2027.data.examArchives.length, 2);
  const arch2026 = save2027.data.examArchives.find(a => a.periodKey === 'SAS-2026-1');
  const arch2027 = save2027.data.examArchives.find(a => a.periodKey === 'SAT-2027-2');
  assert.equal(arch2026.records.find(r => r.studentId === firstStudent.id).noPeserta, 'SAS-2026-1-001');
  assert.equal(arch2027.records.find(r => r.studentId === firstStudent.id).noPeserta, 'SAT-2027-2-102');

  // Generate ulang & simpan pada periode sama (SAS-2026-1) hanya menimpa SAS-2026-1, SAT-2027-2 tetap utuh
  const overwrite2026 = callPost('saveExamNumbering', {
    examCode: 'SAS',
    examYear: '2026',
    semester: '1',
    sortMode: 'per-abjad',
    classOrder: 'desc',
    startNumber: 50,
    entries: [
      { id: firstStudent.id, noPeserta: 'SAS-2026-1-050' },
      { id: secondStudent.id, noPeserta: 'SAS-2026-1-051' }
    ]
  }, loginAdmin.data.token);
  assert.equal(overwrite2026.ok, true);
  assert.equal(overwrite2026.data.examArchives.length, 2);
  assert.equal(
    overwrite2026.data.examArchives.find(a => a.periodKey === 'SAS-2026-1').records.find(r => r.studentId === firstStudent.id).noPeserta,
    'SAS-2026-1-050'
  );
  assert.equal(
    overwrite2026.data.examArchives.find(a => a.periodKey === 'SAT-2027-2').records.find(r => r.studentId === firstStudent.id).noPeserta,
    'SAT-2027-2-102'
  );

  // saveExamRooms memperbarui ruang, kursi, sesi pada Students dan periode aktif tanpa mengubah noPeserta
  const saveRoomsRes = callPost('saveExamRooms', {
    periodKey: 'SAS-2026-1',
    assignments: [
      { id: firstStudent.id, ruang: 'Ruang 2', noKursi: '5', sesi: '2' },
      { id: secondStudent.id, ruang: 'Ruang 3', noKursi: '8', sesi: '2' }
    ],
    seatingConfigs: [
      { ruang: 'Ruang 2', namaRuang: 'Ruang 2', rows: 5, cols: 4 },
      { ruang: 'Ruang 3', namaRuang: 'Ruang 3', rows: 5, cols: 4 }
    ],
    replaceSeating: true
  }, loginAdmin.data.token);
  assert.equal(saveRoomsRes.ok, true);
  const st1AfterRoom = saveRoomsRes.data.students.find(s => s.id === firstStudent.id);
  assert.equal(st1AfterRoom.noPeserta, 'SAS-2026-1-050');
  assert.equal(st1AfterRoom.ruang, 'Ruang 2');
  assert.equal(st1AfterRoom.noKursi, '5');
  assert.equal(st1AfterRoom.sesi, '2');
});

test('Generator penomoran (abjad & per-kelas asc/desc), generator ruang terpisah, dan arsip multi-periode di demoEngine berjalan konsisten', async () => {
  const sample = [
    { id: 's1', nama: 'Zaki', kelas: 'XII-M1', tingkat: 'XII', status: 'Aktif' },
    { id: 's2', nama: 'Budi', kelas: 'X-M1', tingkat: 'X', status: 'Aktif' },
    { id: 's3', nama: 'Andi', kelas: 'XI-M1', tingkat: 'XI', status: 'Aktif' },
    { id: 's4', nama: 'Citra', kelas: 'X-M1', tingkat: 'X', status: 'Aktif' },
    { id: 's5', nama: 'Nonaktif Siswa', kelas: 'X-M1', tingkat: 'X', status: 'Nonaktif' }
  ];

  // 1. Abjad A-Z semua siswa
  const byName = generateExamNumbers(sample, {
    sortMode: 'per-abjad',
    examCode: 'SAS',
    examYear: '2026',
    semester: '1',
    startNumber: 1
  });
  assert.deepEqual(byName.orderedActive.map(s => s.nama), ['Andi', 'Budi', 'Citra', 'Zaki']);
  assert.deepEqual(byName.entries.map(e => e.noPeserta), [
    'SAS-2026-1-001',
    'SAS-2026-1-002',
    'SAS-2026-1-003',
    'SAS-2026-1-004'
  ]);

  // 2. Per kelas naik (X -> XI -> XII)
  const byClassAsc = generateExamNumbers(sample, {
    sortMode: 'per-kelas',
    classOrder: 'asc',
    examCode: 'STS',
    examYear: '2026',
    semester: '1',
    startNumber: 1
  });
  assert.deepEqual(byClassAsc.orderedActive.map(s => `${s.kelas}:${s.nama}`), [
    'X-M1:Budi',
    'X-M1:Citra',
    'XI-M1:Andi',
    'XII-M1:Zaki'
  ]);

  // 3. Per kelas turun (XII -> XI -> X)
  const byClassDesc = generateExamNumbers(sample, {
    sortMode: 'per-kelas',
    classOrder: 'desc',
    examCode: 'STS',
    examYear: '2026',
    semester: '1',
    startNumber: 1
  });
  assert.deepEqual(byClassDesc.orderedActive.map(s => `${s.kelas}:${s.nama}`), [
    'XII-M1:Zaki',
    'XI-M1:Andi',
    'X-M1:Budi',
    'X-M1:Citra'
  ]);

  // 4. Pembagian ruang terpisah hanya mengatur aktif & menjaga noPeserta
  const roomPlan = assignExamRooms(byClassAsc.orderedActive.concat([sample[4]]), {
    roomSpread: 'sequential',
    roomPrefix: 'Ruang ',
    startRoomNumber: 1,
    capacityPerRoom: 2,
    cols: 2,
    sesi: '2'
  });
  assert.equal(roomPlan.assignments.length, 4);
  assert.deepEqual(roomPlan.assignments.map(a => `${a.ruang}:${a.noKursi}:${a.sesi}`), [
    'Ruang 1:1:2',
    'Ruang 1:2:2',
    'Ruang 2:1:2',
    'Ruang 2:2:2'
  ]);

  // 5. Demo engine simpan arsip 2 periode berbeda lalu menimpa periode pertama saja
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k)
  };
  const loginRes = await runDemoAction('login', { username: 'admin', password: 'admin123' });
  const seededTwo = await runDemoAction('importStudents', {
    mode: 'replace',
    students: [
      { nisn: '0092000001', nama: 'PESERTA DEMO SATU', jk: 'L', kelas: 'X-M1', status: 'Aktif' },
      { nisn: '0092000002', nama: 'PESERTA DEMO DUA', jk: 'P', kelas: 'X-M1', status: 'Aktif' }
    ]
  }, loginRes.token);
  const firstTwo = seededTwo.filter(s => s.status !== 'Nonaktif').slice(0, 2);

  const d1 = await runDemoAction('saveExamNumbering', {
    examCode: 'SAS',
    examYear: '2026',
    semester: '1',
    sortMode: 'per-kelas',
    classOrder: 'asc',
    startNumber: 1,
    entries: firstTwo.map((s, idx) => ({ id: s.id, noPeserta: `SAS-2026-1-00${idx + 1}` }))
  }, loginRes.token);
  assert.equal(d1.examArchives.length, 1);

  const d2 = await runDemoAction('saveExamNumbering', {
    examCode: 'SAT',
    examYear: '2027',
    semester: '2',
    sortMode: 'per-abjad',
    classOrder: 'desc',
    startNumber: 1,
    entries: firstTwo.map((s, idx) => ({ id: s.id, noPeserta: `SAT-2027-2-00${idx + 1}` }))
  }, loginRes.token);
  assert.equal(d2.examArchives.length, 2);

  const d3 = await runDemoAction('saveExamRooms', {
    periodKey: 'SAT-2027-2',
    assignments: firstTwo.map((s, idx) => ({ id: s.id, ruang: 'Ruang 4', noKursi: String(idx + 1), sesi: '3' })),
    seatingConfigs: [{ ruang: 'Ruang 4', namaRuang: 'Ruang 4', rows: 5, cols: 4 }],
    replaceSeating: true
  }, loginRes.token);
  assert.equal(d3.students.find(s => s.id === firstTwo[0].id).ruang, 'Ruang 4');
  assert.equal(d3.examArchives.find(a => a.periodKey === 'SAS-2026-1').records[0].noPeserta, 'SAS-2026-1-001');
  assert.equal(d3.examArchives.find(a => a.periodKey === 'SAT-2027-2').records.find(r => r.studentId === firstTwo[0].id).ruang, 'Ruang 4');
});

test('Acak kelas berdasarkan rombel maupun jenjang kelas sama (X, XI, XII berjauhan) menjamin 0 berdekatan sejajar', () => {
  // 1. Uji acak rombel anti-berdekatan pada 5 rombel (100 siswa) di 5 ruang dengan 2 seed RNG berbeda
  const pool = [];
  ['X-M1', 'X-M2', 'XI-M1', 'XII-M1', 'XII-M2'].forEach((kelas, cIdx) => {
    for (let i = 0; i < 20; i++) {
      pool.push({ id: `rnd_${cIdx}_${i}`, nama: `SISWA ${cIdx}-${i}`, kelas, status: 'Aktif' });
    }
  });
  let sA = 42;
  const rngA = () => { sA = (sA * 1664525 + 1013904223) >>> 0; return sA / 4294967296; };
  let sB = 99991;
  const rngB = () => { sB = (sB * 1664525 + 1013904223) >>> 0; return sB / 4294967296; };

  const planA = assignExamRooms(pool, { roomSpread: 'anti-adjacent', roomCount: 5, capacityPerRoom: 20, cols: 4, randomFn: rngA });
  const planB = assignExamRooms(pool, { roomSpread: 'anti-adjacent', roomCount: 5, capacityPerRoom: 20, cols: 4, randomFn: rngB });
  assert.equal(planA.adjacentOrthoConflicts, 0);
  assert.equal(planA.adjacentDiagConflicts, 0);
  assert.equal(planB.adjacentOrthoConflicts, 0);
  assert.equal(planB.adjacentDiagConflicts, 0);

  const evalRows = planA.assignments.map(a => ({
    student: pool.find(p => p.id === a.id),
    ruang: a.ruang,
    noKursi: a.noKursi
  }));
  const liveEval = evaluateSeatingAdjacency(evalRows, planA.seatingConfigs, 'rombel');
  assert.deepEqual(liveEval, { ortho: 0, diag: 0 });
  assert.notEqual(
    JSON.stringify(planA.assignments.map(a => `${a.id}:${a.ruang}:${a.noKursi}`)),
    JSON.stringify(planB.assignments.map(a => `${a.id}:${a.ruang}:${a.noKursi}`))
  );

  // 2. Uji acak anti-berdekatan jenjang kelas sama (X, XI, XII harus berjauh-jauhan) — X-M1 & X-M2 tidak boleh bersebelahan!
  const jenjangPool = [];
  ['X-M1', 'X-M2', 'XI-M1', 'XI-M2', 'XII-M1', 'XII-M2'].forEach((kelas, cIdx) => {
    for (let i = 0; i < 20; i++) {
      jenjangPool.push({
        id: `jj_${cIdx}_${i}`,
        nama: `PESERTA ${kelas} ${i}`,
        kelas,
        tingkat: kelas.startsWith('XII') ? 'Kelas 12' : (kelas.startsWith('XI') ? 'Kelas 11' : 'Kelas 10'),
        status: 'Aktif'
      });
    }
  });
  const jenjangPlan = assignExamRooms(jenjangPool, {
    roomSpread: 'anti-adjacent-jenjang',
    roomCount: 6,
    capacityPerRoom: 20,
    cols: 4,
    randomFn: rngA
  });
  assert.equal(jenjangPlan.adjacentOrthoConflicts, 0);
  const jenjangEvalRows = jenjangPlan.assignments.map(a => ({
    student: jenjangPool.find(p => p.id === a.id),
    ruang: a.ruang,
    noKursi: a.noKursi
  }));
  const jenjangCheck = evaluateSeatingAdjacency(jenjangEvalRows, jenjangPlan.seatingConfigs, 'jenjang');
  assert.equal(jenjangCheck.ortho, 0, 'Siswa satu jenjang tingkat (mis. X-M1 & X-M2) tidak boleh bersebelahan kiri/kanan/depan/belakang');
  assert.equal(jenjangPlan.seatingConfigs[0].layoutType, 'anti-adjacent-jenjang');

  // Uji tata ulang denah 5 kolom (seperti 15-20 kursi/ruang dengan 5 kolom) untuk pemisahan jenjang X, XI, XII
  const fiveColRoomStudents = [
    ...['X-M1', 'X-M2', 'XI-M1', 'XI-M2', 'XII-M1', 'XII-M2'].flatMap((kelas, idx) => [
      { id: `fc_${idx}_1`, nama: `S_${kelas}_1`, kelas, tingkat: kelas.startsWith('XII') ? 'Kelas 12' : (kelas.startsWith('XI') ? 'Kelas 11' : 'Kelas 10'), status: 'Aktif' },
      { id: `fc_${idx}_2`, nama: `S_${kelas}_2`, kelas, tingkat: kelas.startsWith('XII') ? 'Kelas 12' : (kelas.startsWith('XI') ? 'Kelas 11' : 'Kelas 10'), status: 'Aktif' },
      { id: `fc_${idx}_3`, nama: `S_${kelas}_3`, kelas, tingkat: kelas.startsWith('XII') ? 'Kelas 12' : (kelas.startsWith('XI') ? 'Kelas 11' : 'Kelas 10'), status: 'Aktif' }
    ])
  ];
  const fiveColArrange = distributeStudentsAntiAdjacent(fiveColRoomStudents, {
    roomNames: ['Ruang 1'],
    cols: 5,
    rows: 4,
    groupBy: 'jenjang',
    randomFn: rngA
  });
  assert.equal(fiveColArrange.adjacentOrthoConflicts, 0);
  const fiveColHtml = renderSeatingTab({
    ...appStore.getState(),
    students: fiveColArrange.updatedStudents,
    exam: { ...appStore.getState().exam, seating: fiveColArrange.seatingConfigs }
  });
  assert.ok(!fiveColHtml.includes('seat-conflict"'));
  assert.ok(fiveColHtml.includes('0 Berdekatan Sejenjang'));

  // 3. Uji 2 rombel berimbang (50% / 50%) tetap menghasilkan 0 sekelas bersebelahan kiri/kanan/depan/belakang
  const twoClasses = [];
  for (let i = 0; i < 16; i++) {
    twoClasses.push({ id: `a_${i}`, nama: `A${i}`, kelas: '6A', status: 'Aktif' });
    twoClasses.push({ id: `b_${i}`, nama: `B${i}`, kelas: '6B', status: 'Aktif' });
  }
  const twoClassPlan = assignExamRooms(twoClasses, { roomSpread: 'anti-adjacent', roomCount: 2, capacityPerRoom: 16, cols: 4, randomFn: rngA });
  assert.equal(twoClassPlan.adjacentOrthoConflicts, 0);
});

test('Margin cetak PDF A4 presisi, tab Berita Acara resmi & Daftar Hadir Pengawas per Sesi 1-3 berfungsi akurat', async () => {
  const printCss = fs.readFileSync(path.resolve('src/styles/print.css'), 'utf8');
  assert.ok(printCss.includes('margin: 14mm 15mm;'), 'Margin default A4 harus 14mm 15mm agar tidak terpotong');
  assert.ok(printCss.includes('@page cards10'), 'Halaman 10 kartu/lembar harus memakai @page cards10');
  assert.ok(printCss.includes('padding: 2mm 4mm;'), '.print-doc harus memiliki padding aman');
  assert.ok(printCss.includes('overflow-wrap: anywhere;'), '.print-seat-box harus membungkus teks panjang');

  await runDemoAction('resetDemoData');
  const loginRes = await runDemoAction('login', { username: 'admin', password: 'admin123' });
  const boot = await runDemoAction('getAdminBootstrap', {}, loginRes.token);

  // Uji 10-kartu per lembar A4 memakai kelas .print-sheet-cards-10
  const tenStudents = Array.from({ length: 10 }, (_, idx) => ({
    id: `ten_${idx}`,
    nisn: `00811223${String(idx).padStart(2, '0')}`,
    nama: `PESERTA ${idx + 1}`,
    kelas: 'XII-M1',
    ruang: 'Ruang 1',
    nomorUjian: `SAS-2026-1-00${idx + 1}`,
    noKursi: String(idx + 1),
    sesi: '1',
    status: 'Aktif'
  }));
  const tenPayload = renderCardsPrintPayload(tenStudents, 'front-10', boot.settings, boot.assets, boot.exam);
  assert.ok(tenPayload.includes('class="print-sheet print-sheet-cards-10"'));

  // Uji Menu Atur Ujian memuat 6 tab termasuk Daftar Hadir Pengawas & Berita Acara
  const examPageState = {
    ...appStore.getState(),
    user: boot.user,
    settings: {
      ...boot.settings,
      namaSekolah: 'SMA NEGERI 20 TEBO',
      alamat: 'Jl. Terigu, Desa Sari Mulya, Kec. Rimbo Ilir',
      kota: 'Kabupaten Tebo',
      namaUjian: 'Penilaian Sumatif Akhir Semester Ganjil',
      tahunAjaran: '2026/2027'
    },
    assets: boot.assets,
    students: tenStudents,
    exam: {
      ...boot.exam,
      schedules: [
        { id: 'sch_1', hari: 'Senin', tanggal: '2026-11-02', jamMulai: '07:30', jamSelesai: '09:00', sesi: '1', mataPelajaran: 'Bahasa Indonesia' }
      ],
      supervisors: [
        { id: 'sup_1', nama: 'Budi Santoso, S.Pd.', nip: '198501012010011001', kode: 'BS' },
        { id: 'sup_2', nama: 'Siti Rahma, S.Pd.', nip: '198702022011012002', kode: 'SR' },
        { id: 'sup_3', nama: 'Dedi Kurniawan, M.Pd.', nip: '198903032012011003', kode: 'DK' }
      ],
      supervisorSchedules: [
        { id: 'ss_1', tanggal: '2026-11-02', jamMulai: '07:30', jamSelesai: '09:00', sesi: '1', ruang: 'Ruang 1', mataPelajaran: 'Bahasa Indonesia', pengawas1Id: 'sup_1' },
        { id: 'ss_2', tanggal: '2026-11-02', jamMulai: '09:30', jamSelesai: '11:00', sesi: '2', ruang: 'Ruang 1', mataPelajaran: 'Matematika', pengawas1Id: 'sup_2' },
        { id: 'ss_3', tanggal: '2026-11-02', jamMulai: '11:30', jamSelesai: '13:00', sesi: '3', ruang: 'Ruang 2', mataPelajaran: 'Bahasa Inggris', pengawas1Id: 'sup_3' }
      ]
    }
  };

  const setupHtml = renderExamSetupPage(examPageState);
  assert.ok(setupHtml.includes('data-exam-tab="daftar-hadir-pengawas"'));
  assert.ok(setupHtml.includes('data-exam-tab="berita-acara"'));

  // Uji Helper Terbilang & Tanggal Indonesia untuk Berita Acara
  assert.equal(numberToIndonesianWords(2026), 'dua ribu dua puluh enam');
  const dateParts = getDatePartsIndo('2026-11-02');
  assert.equal(dateParts.dayName, 'Senin');
  assert.equal(dateParts.monthName, 'November');
  assert.equal(dateParts.yearWords, 'dua ribu dua puluh enam');

  // Uji Tab Berita Acara (terisi & mode kosong)
  const minutesHtml = renderMinutesTab({ ...examPageState, examTab: 'berita-acara' });
  assert.ok(minutesHtml.includes('BERITA ACARA'));
  assert.ok(minutesHtml.includes('Pada hari ini,'));
  assert.ok(minutesHtml.includes('dua ribu dua puluh enam'));
  assert.ok(minutesHtml.includes('Telah diselenggarakan'));
  assert.ok(minutesHtml.includes('Catatan selama pelaksanaan ujian berlangsung :'));
  assert.ok(minutesHtml.includes('Demikianlah berita acara ini dibuat dengan sebenarnya.'));
  assert.ok(minutesHtml.includes('Pengawas Ujian'));
  assert.ok(minutesHtml.includes('Budi Santoso, S.Pd.'));

  const blankBaHtml = renderBeritaAcaraDocHtml({
    settings: examPageState.settings,
    assets: examPageState.assets,
    schedule: examPageState.exam.schedules[0],
    ruang: 'Ruang 1',
    totalPeserta: 10
  }, { hadirCount: '10', tidakHadirCount: '0', absentNumbers: '', supervisorName: 'Budi Santoso, S.Pd.', catatan: '' }, { fillMode: 'blank' });
  assert.ok(blankBaHtml.includes('Pada hari ini, ............. tanggal .......... bulan ................. tahun .....................'));

  // Uji Tab Daftar Hadir Pengawas (Sesi 1, 2, 3 dari Jadwal Pengawas + Tanda Tangan zig-zag)
  const supAttHtml = renderSupervisorAttendanceTab({ ...examPageState, examTab: 'daftar-hadir-pengawas' });
  assert.ok(supAttHtml.includes('Budi Santoso, S.Pd.'));
  assert.ok(supAttHtml.includes('Siti Rahma, S.Pd.'));
  assert.ok(supAttHtml.includes('Dedi Kurniawan, M.Pd.'));
  assert.ok(supAttHtml.includes('Sesi 1'));
  assert.ok(supAttHtml.includes('Sesi 2'));
  assert.ok(supAttHtml.includes('Sesi 3'));

  const supPrintHtml = renderSupervisorAttendanceSheetHtml(examPageState, '2026-11-02', 'all');
  assert.ok(supPrintHtml.includes('DAFTAR HADIR PENGAWAS'));
  assert.ok(supPrintHtml.includes('TAHUN PELAJARAN 2026/2027'));
  assert.ok(supPrintHtml.includes('print-sup-att-sig-left'));
});
