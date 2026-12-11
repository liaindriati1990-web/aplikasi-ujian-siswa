/**
 * examImportExport.js
 * Template Excel (.xlsx) & Parser Import untuk ke-5 tab menu Atur Ujian:
 * 1. Tata Tertib Ujian
 * 2. Denah Tempat Duduk
 * 3. Jadwal Ujian
 * 4. Master Pengawas & Jadwal Pengawas (Nama Guru Pengawas)
 * 5. Daftar Hadir Siswa
 */

import { buildXlsxBytes, normalizeExcelDate, normalizeExcelTime } from './xlsxHelper.js';
import { readSpreadsheetMatrix, triggerFileDownload } from './csvExcel.js';
import { openModal } from '../components/Modal.js';
import { showToast } from '../components/Toast.js';
import { escapeHtml, uid } from './dom.js';

function normalizeHeader(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function buildHeaderIndex(headerRow, aliasMap) {
  const map = {};
  (headerRow || []).forEach((col, idx) => {
    const key = aliasMap[normalizeHeader(col)] || normalizeHeader(col);
    if (key && map[key] === undefined) map[key] = idx;
  });
  return map;
}

function cell(row, idx) {
  if (idx === undefined || idx < 0 || !row) return '';
  return String(row[idx] ?? '').trim();
}

// 1. Tata Tertib Ujian
export function buildRulesTemplateXlsx() {
  return buildXlsxBytes([
    ['Urutan', 'Isi Tata Tertib', 'Status'],
    ['1', 'Peserta ujian wajib hadir di ruang ujian paling lambat 15 menit sebelum ujian dimulai.', 'Aktif'],
    ['2', 'Peserta wajib membawa dan menunjukkan Kartu Tanda Peserta Ujian yang sah.', 'Aktif']
  ], 'Template Tata Tertib');
}

export function parseRulesMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { items: [], errors: ['Minimal harus ada header dan 1 baris tata tertib.'] };
  }
  const idxMap = buildHeaderIndex(matrix[0], {
    'urutan': 'urutan',
    'no': 'urutan',
    'isi tata tertib': 'isi',
    'tata tertib': 'isi',
    'isi': 'isi',
    'peraturan': 'isi',
    'status': 'aktif',
    'aktif': 'aktif'
  });

  const items = [];
  const errors = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every(c => !String(c || '').trim())) continue;
    const isi = cell(row, idxMap.isi);
    if (!isi) {
      errors.push(`Baris ${i + 1}: Isi tata tertib kosong.`);
      continue;
    }
    const statusRaw = cell(row, idxMap.aktif).toLowerCase();
    const aktif = statusRaw !== 'nonaktif' && statusRaw !== 'false' && statusRaw !== 'tidak';
    items.push({
      id: uid('rule'),
      urutan: Number(cell(row, idxMap.urutan)) || (items.length + 1),
      isi,
      aktif
    });
  }
  items.sort((a, b) => a.urutan - b.urutan);
  return { items, errors };
}

// 2. Denah Tempat Duduk
export function buildSeatingTemplateXlsx() {
  return buildXlsxBytes([
    ['Ruang', 'Nomor Meja', 'Nomor Ujian', 'NISN', 'Nama Siswa'],
    ['Ruang 1', '1', 'SAS-2027-2-001', '0081234501', 'AHMAD FAUZI PRATAMA'],
    ['Ruang 1', '2', 'SAS-2027-2-002', '0081234502', 'SITI RAHMA PUTRI']
  ], 'Template Denah Duduk');
}

export function parseSeatingMatrix(matrix, students = [], existingSeating = []) {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { items: [], errors: ['Minimal harus ada header dan 1 baris penempatan kursi.'] };
  }
  const idxMap = buildHeaderIndex(matrix[0], {
    'ruang': 'ruang',
    'ruang ujian': 'ruang',
    'nomor meja': 'seat',
    'no meja': 'seat',
    'no kursi': 'seat',
    'nomor kursi': 'seat',
    'kursi': 'seat',
    'meja': 'seat',
    'nomor ujian': 'noPeserta',
    'no ujian': 'noPeserta',
    'no peserta': 'noPeserta',
    'nisn': 'nisn',
    'nama siswa': 'nama',
    'nama': 'nama'
  });

  const byNoPeserta = new Map(students.filter(s => s.noPeserta).map(s => [String(s.noPeserta).trim().toLowerCase(), s]));
  const byNisn = new Map(students.filter(s => s.nisn).map(s => [String(s.nisn).trim(), s]));
  const byNama = new Map(students.filter(s => s.nama).map(s => [String(s.nama).trim().toUpperCase(), s]));

  const roomMap = new Map();
  const errors = [];

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every(c => !String(c || '').trim())) continue;
    const ruang = cell(row, idxMap.ruang);
    const seatNo = cell(row, idxMap.seat).replace(/\D/g, '');
    const noPeserta = cell(row, idxMap.noPeserta);
    const nisn = cell(row, idxMap.nisn);
    const nama = cell(row, idxMap.nama);

    if (!ruang || !seatNo) {
      errors.push(`Baris ${i + 1}: Ruang dan Nomor Meja wajib diisi.`);
      continue;
    }

    const foundStudent =
      (noPeserta && byNoPeserta.get(noPeserta.toLowerCase())) ||
      (nisn && byNisn.get(nisn)) ||
      (nama && byNama.get(nama.toUpperCase()));

    if (!foundStudent) {
      errors.push(`Baris ${i + 1}: Peserta "${nama || nisn || noPeserta || '-'}" tidak ditemukan di Data Siswa.`);
      continue;
    }

    if (!roomMap.has(ruang)) {
      const prev = existingSeating.find(d => d.ruang === ruang);
      roomMap.set(ruang, {
        ruang,
        namaRuang: prev?.namaRuang || ruang,
        rows: Number(prev?.rows || 5),
        cols: Number(prev?.cols || 4),
        layoutType: prev?.layoutType || 'regular',
        deskGap: prev?.deskGap || 'single',
        assignments: {}
      });
    }
    const entry = roomMap.get(ruang);
    entry.assignments[seatNo] = foundStudent.id;
    const seatInt = Number(seatNo);
    if (seatInt > entry.rows * entry.cols) {
      entry.rows = Math.ceil(seatInt / entry.cols);
    }
  }

  return { items: [...roomMap.values()], errors };
}

// 3. Jadwal Ujian
export function buildSchedulesTemplateXlsx() {
  return buildXlsxBytes([
    ['Hari', 'Tanggal', 'Jam Mulai', 'Jam Selesai', 'Sesi', 'Mata Pelajaran', 'Tingkat', 'Jurusan', 'Keterangan'],
    ['Senin', '2026-12-07', '07:30', '09:30', '1', 'Bahasa Indonesia', 'Semua', 'Semua', 'Ruang 1 - Ruang 6'],
    ['Selasa', '2026-12-08', '07:30', '09:30', '1', 'Matematika', 'Semua', 'Semua', 'Membawa alat tulis']
  ], 'Template Jadwal Ujian');
}

export function parseSchedulesMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { items: [], errors: ['Minimal harus ada header dan 1 baris jadwal ujian.'] };
  }
  const idxMap = buildHeaderIndex(matrix[0], {
    'hari': 'hari',
    'tanggal': 'tanggal',
    'jam mulai': 'jamMulai',
    'mulai': 'jamMulai',
    'jam selesai': 'jamSelesai',
    'selesai': 'jamSelesai',
    'sesi': 'sesi',
    'mata pelajaran': 'mataPelajaran',
    'mapel': 'mataPelajaran',
    'mata uji': 'mataPelajaran',
    'tingkat': 'tingkat',
    'kelas': 'tingkat',
    'jurusan': 'jurusan',
    'program': 'jurusan',
    'keterangan': 'keterangan'
  });

  const items = [];
  const errors = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every(c => !String(c || '').trim())) continue;
    const mataPelajaran = cell(row, idxMap.mataPelajaran);
    if (!mataPelajaran) {
      errors.push(`Baris ${i + 1}: Mata Pelajaran kosong.`);
      continue;
    }
    items.push({
      id: uid('jdw'),
      hari: cell(row, idxMap.hari) || 'Senin',
      tanggal: normalizeExcelDate(cell(row, idxMap.tanggal)),
      jamMulai: normalizeExcelTime(cell(row, idxMap.jamMulai)) || '07:30',
      jamSelesai: normalizeExcelTime(cell(row, idxMap.jamSelesai)) || '09:30',
      sesi: cell(row, idxMap.sesi) || '1',
      mataPelajaran,
      tingkat: cell(row, idxMap.tingkat) || 'Semua',
      jurusan: cell(row, idxMap.jurusan) || 'Semua',
      keterangan: cell(row, idxMap.keterangan)
    });
  }
  return { items, errors };
}

// 4A. Master Data Pengawas
export function buildSupervisorsTemplateXlsx() {
  return buildXlsxBytes([
    ['Kode', 'Nama Guru Pengawas', 'NIP / NIY', 'Jabatan', 'No HP'],
    ['P-01', 'Budi Santoso, S.Pd.', '19820315 200903 1 002', 'Guru Matematika', '081234567801'],
    ['P-02', 'Rina Marlina, M.Pd.', '19850721 201001 2 011', 'Guru Bahasa Indonesia', '081234567802']
  ], 'Template Guru Pengawas');
}

export function parseSupervisorsMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { items: [], errors: ['Minimal harus ada header dan 1 baris data pengawas.'] };
  }
  const idxMap = buildHeaderIndex(matrix[0], {
    'kode': 'kode',
    'nama guru pengawas': 'nama',
    'nama pengawas': 'nama',
    'nama': 'nama',
    'nip / niy': 'nip',
    'nip': 'nip',
    'jabatan': 'jabatan',
    'no hp': 'noHp',
    'no. hp': 'noHp',
    'hp': 'noHp'
  });

  const items = [];
  const errors = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every(c => !String(c || '').trim())) continue;
    const nama = cell(row, idxMap.nama);
    if (!nama) {
      errors.push(`Baris ${i + 1}: Nama Guru Pengawas kosong.`);
      continue;
    }
    items.push({
      id: uid('pgw'),
      kode: cell(row, idxMap.kode),
      nama,
      nip: cell(row, idxMap.nip),
      jabatan: cell(row, idxMap.jabatan) || 'Guru / Pengawas',
      noHp: cell(row, idxMap.noHp)
    });
  }
  return { items, errors };
}

// 4B. Jadwal Pengawas (tanpa Pengawas 2, menggunakan Nama Guru Pengawas)
export function buildSupervisorSchedulesTemplateXlsx() {
  return buildXlsxBytes([
    ['Tanggal', 'Jam Mulai', 'Jam Selesai', 'Sesi', 'Ruang', 'Mata Pelajaran', 'Nama Guru Pengawas', 'Kode Pengawas', 'Catatan'],
    ['2026-12-07', '07:30', '09:30', '1', 'Ruang 1', 'Bahasa Indonesia', 'Budi Santoso, S.Pd.', 'P-01', 'Hadir 15 menit lebih awal'],
    ['2026-12-07', '07:30', '09:30', '1', 'Ruang 2', 'Bahasa Indonesia', 'Rina Marlina, M.Pd.', 'P-02', '']
  ], 'Template Jadwal Pengawas');
}

export function parseSupervisorSchedulesMatrix(matrix, existingSupervisors = []) {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { schedules: [], newSupervisors: [], errors: ['Minimal harus ada header dan 1 baris jadwal pengawas.'] };
  }
  const idxMap = buildHeaderIndex(matrix[0], {
    'tanggal': 'tanggal',
    'jam mulai': 'jamMulai',
    'mulai': 'jamMulai',
    'jam selesai': 'jamSelesai',
    'selesai': 'jamSelesai',
    'sesi': 'sesi',
    'ruang': 'ruang',
    'ruang ujian': 'ruang',
    'mata pelajaran': 'mataPelajaran',
    'mapel': 'mataPelajaran',
    'nama guru pengawas': 'pengawasNama',
    'guru pengawas': 'pengawasNama',
    'pengawas 1': 'pengawasNama',
    'pengawas': 'pengawasNama',
    'kode pengawas': 'kodePengawas',
    'kode': 'kodePengawas',
    'catatan': 'catatan'
  });

  const supPool = [...existingSupervisors];
  const newSupervisors = [];
  const schedules = [];
  const errors = [];

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every(c => !String(c || '').trim())) continue;
    const ruang = cell(row, idxMap.ruang);
    const pengawasNama = cell(row, idxMap.pengawasNama);
    const kodePengawas = cell(row, idxMap.kodePengawas);

    if (!ruang) {
      errors.push(`Baris ${i + 1}: Ruang wajib diisi.`);
      continue;
    }

    let matchedSup = null;
    if (kodePengawas) {
      matchedSup = supPool.find(p => String(p.kode || '').trim().toLowerCase() === kodePengawas.toLowerCase());
    }
    if (!matchedSup && pengawasNama) {
      matchedSup = supPool.find(p => String(p.nama || '').trim().toLowerCase() === pengawasNama.toLowerCase());
    }
    if (!matchedSup && pengawasNama) {
      matchedSup = {
        id: uid('pgw'),
        kode: kodePengawas,
        nama: pengawasNama,
        nip: '',
        jabatan: 'Guru / Pengawas',
        noHp: ''
      };
      supPool.push(matchedSup);
      newSupervisors.push(matchedSup);
    }

    schedules.push({
      id: uid('jpw'),
      tanggal: normalizeExcelDate(cell(row, idxMap.tanggal)),
      jamMulai: normalizeExcelTime(cell(row, idxMap.jamMulai)) || '07:30',
      jamSelesai: normalizeExcelTime(cell(row, idxMap.jamSelesai)) || '09:30',
      sesi: cell(row, idxMap.sesi) || '1',
      ruang,
      mataPelajaran: cell(row, idxMap.mataPelajaran),
      pengawas1Id: matchedSup ? matchedSup.id : '',
      pengawas2Id: '',
      catatan: cell(row, idxMap.catatan)
    });
  }

  return { schedules, newSupervisors, errors };
}

// 5. Daftar Hadir Siswa (Setup Info Ruang / Pengawas / Berita Acara)
export function buildAttendanceTemplateXlsx() {
  return buildXlsxBytes([
    ['Ruang', 'Tanggal', 'Sesi', 'Mata Pelajaran', 'Nama Guru Pengawas', 'Berita Acara'],
    ['Ruang 1', '2026-12-07', '1', 'Bahasa Indonesia', 'Budi Santoso, S.Pd.', ''],
    ['Ruang 2', '2026-12-07', '1', 'Bahasa Indonesia', 'Rina Marlina, M.Pd.', '']
  ], 'Template Daftar Hadir');
}

export function parseAttendanceMatrix(matrix, schedules = []) {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { items: [], errors: ['Minimal harus ada header dan 1 baris data daftar hadir.'] };
  }
  const idxMap = buildHeaderIndex(matrix[0], {
    'ruang': 'ruang',
    'ruang ujian': 'ruang',
    'tanggal': 'tanggal',
    'sesi': 'sesi',
    'mata pelajaran': 'mataPelajaran',
    'mapel': 'mataPelajaran',
    'nama guru pengawas': 'pengawasNama',
    'nama pengawas': 'pengawasNama',
    'pengawas': 'pengawasNama',
    'berita acara': 'beritaAcara',
    'catatan': 'beritaAcara'
  });

  const items = [];
  const errors = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every(c => !String(c || '').trim())) continue;
    const ruang = cell(row, idxMap.ruang);
    if (!ruang) {
      errors.push(`Baris ${i + 1}: Ruang wajib diisi.`);
      continue;
    }
    const mataPelajaran = cell(row, idxMap.mataPelajaran) || 'Ujian Sekolah';
    const sesi = cell(row, idxMap.sesi) || '1';
    const tanggal = normalizeExcelDate(cell(row, idxMap.tanggal));
    const matchedSchedule = schedules.find(
      s => String(s.mataPelajaran || '').toLowerCase() === mataPelajaran.toLowerCase() &&
        (!tanggal || s.tanggal === tanggal)
    );
    const jadwalId = matchedSchedule ? matchedSchedule.id : 'umum';

    items.push({
      id: `${ruang}_${jadwalId}_${sesi}`,
      tanggal: tanggal || matchedSchedule?.tanggal || '',
      sesi,
      ruang,
      jadwalId,
      mataPelajaran,
      records: {},
      beritaAcara: cell(row, idxMap.beritaAcara),
      pengawasNama: cell(row, idxMap.pengawasNama)
    });
  }
  return { items, errors };
}

/**
 * Dialog modal seragam untuk Download Template Excel (.xlsx) & Import di seluruh tab Atur Ujian.
 */
export function openExamImportModal({
  title,
  description,
  templateFilename,
  buildTemplateBytes,
  parseMatrix,
  allowModeSelect = true,
  onImport
}) {
  let isClosed = false;
  openModal({
    title,
    bodyHtml: `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div style="padding:12px;border-radius:10px;background:var(--theme-soft-bg);border:1px solid var(--theme-ring);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div style="font-size:12.5px;color:var(--theme-soft-text);">
            <strong>Template Excel (.xlsx)</strong><br/>
            ${escapeHtml(description)}
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="ex-dl-template-btn">
            Download Template (.xlsx)
          </button>
        </div>

        <div class="form-group">
          <label class="form-label">Pilih File Excel (.xlsx) atau CSV</label>
          <input type="file" id="ex-import-file" accept=".xlsx,.csv,.txt" class="form-control" />
        </div>

        ${allowModeSelect ? `
          <div class="form-group">
            <label class="form-label">Mode Import</label>
            <select id="ex-import-mode" class="form-control">
              <option value="merge">Tambahkan / Gabungkan ke Data yang Ada</option>
              <option value="replace">Ganti Seluruh Data Lama</option>
            </select>
          </div>
        ` : ''}

        <div id="ex-import-status" style="font-size:12.5px;color:var(--text-muted);">Belum ada file dipilih.</div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="button" class="btn btn-primary" id="ex-import-submit-btn" disabled>Import Sekarang</button>
    `,
    onClose() {
      isClosed = true;
    },
    onMount(modalEl, close) {
      let parsedResult = null;
      const fileInput = modalEl.querySelector('#ex-import-file');
      const statusEl = modalEl.querySelector('#ex-import-status');
      const submitBtn = modalEl.querySelector('#ex-import-submit-btn');

      modalEl.querySelector('#ex-dl-template-btn').addEventListener('click', () => {
        const bytes = buildTemplateBytes();
        triggerFileDownload(
          templateFilename,
          bytes,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        showToast('Template Excel (.xlsx) berhasil diunduh.', 'success');
      });

      fileInput.addEventListener('click', () => {
        fileInput.value = '';
      });

      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        statusEl.textContent = 'Membaca & memvalidasi file...';
        submitBtn.disabled = true;
        try {
          const matrix = await readSpreadsheetMatrix(file);
          if (isClosed) return;
          const result = parseMatrix(matrix);
          const count = result.count ?? (result.items ? result.items.length : 0);
          const errors = result.errors || [];
          parsedResult = result;

          if (count === 0) {
            statusEl.innerHTML = `<span style="color:var(--danger);">Tidak ada baris valid. ${errors.slice(0, 3).map(escapeHtml).join(' ')}</span>`;
            submitBtn.disabled = true;
          } else {
            const warnHtml = errors.length > 0
              ? `<div style="margin-top:6px;color:var(--warning);">Dilewati ${errors.length} baris invalid: ${errors.slice(0, 3).map(escapeHtml).join(' | ')}</div>`
              : '';
            statusEl.innerHTML = `<span style="color:var(--success);font-weight:700;">Siap mengimpor ${count} baris data valid!</span>${warnHtml}`;
            submitBtn.disabled = false;
          }
        } catch (err) {
          if (isClosed) return;
          statusEl.innerHTML = `<span style="color:var(--danger);">Gagal membaca file: ${escapeHtml(err.message)}</span>`;
        }
      });

      submitBtn.addEventListener('click', async () => {
        if (!parsedResult) return;
        const mode = modalEl.querySelector('#ex-import-mode')?.value || 'merge';
        submitBtn.disabled = true;
        submitBtn.textContent = 'Mengimpor...';
        try {
          await onImport(parsedResult, mode);
          if (!isClosed) close();
        } catch (err) {
          if (!isClosed) {
            statusEl.innerHTML = `<span style="color:var(--danger);font-weight:600;">Gagal mengimpor: ${escapeHtml(err.message)}</span>`;
            submitBtn.textContent = 'Import Sekarang';
            submitBtn.disabled = false;
          }
          showToast(err.message, 'error');
        }
      });
    }
  });
}
