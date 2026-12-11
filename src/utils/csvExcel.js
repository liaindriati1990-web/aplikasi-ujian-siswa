/**
 * csvExcel.js
 * Import & Export data siswa format Excel (.xlsx kolom terpisah + proteksi nol depan NISN) & CSV.
 * - Hanya menerima kolom biodata ter-whitelist (menolak Mass Assignment)
 * - Mendukung sel CSV multiline dalam tanda kutip & proteksi CSV Formula Injection
 * - Disesuaikan khusus jenjang SD/MI, SMP/MTs, dan SLTA (SMA/MA & SMK/MAK)
 */

import { buildXlsxBytes, parseXlsxBuffer, normalizeExcelDate } from './xlsxHelper.js';
import { isValidNisn, normalizeStudentName } from './validators.js';
import { normalizeRombelName } from '../config/rombels.config.js';
import { normalizeJenjangId } from '../config/jenjang.config.js';
import { sanitizeSpreadsheetCell } from './dom.js';

const TEMPLATE_COLUMNS = [
  { key: 'noUrutDapodik', label: 'No Urut Dapodik' },
  { key: 'nis', label: 'NIS' },
  { key: 'nisn', label: 'NISN' },
  { key: 'nama', label: 'Nama Lengkap' },
  { key: 'jk', label: 'JK' },
  { key: 'tempatLahir', label: 'Tempat Lahir' },
  { key: 'tanggalLahir', label: 'Tanggal Lahir' },
  { key: 'tingkat', label: 'Tingkat' },
  { key: 'kelas', label: 'Kelas' },
  { key: 'jurusan', label: 'Jurusan' },
  { key: 'status', label: 'Status' }
];

const EXPORT_COLUMNS = [
  { key: 'noPeserta', label: 'No Ujian' },
  ...TEMPLATE_COLUMNS,
  { key: 'ruang', label: 'Ruang' },
  { key: 'noKursi', label: 'No Kursi' },
  { key: 'sesi', label: 'Sesi' }
];

const ALLOWED_IMPORT_KEYS = new Set([
  'noUrutDapodik',
  'nis',
  'nisn',
  'nama',
  'jk',
  'tempatLahir',
  'tanggalLahir',
  'jenjang',
  'tingkat',
  'kelas',
  'jurusan',
  'status'
]);

function escapeCsvCell(value) {
  const str = sanitizeSpreadsheetCell(value);
  if (/[",\r\n;\t]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function studentsToCsv(students = []) {
  const headerLine = EXPORT_COLUMNS.map(c => escapeCsvCell(c.label)).join(';');
  const lines = students.map(student =>
    EXPORT_COLUMNS.map(c => {
      const val = c.key === 'nama' ? normalizeStudentName(student[c.key]) : (student[c.key] || '');
      return escapeCsvCell(val);
    }).join(';')
  );
  return '\uFEFF' + [headerLine, ...lines].join('\r\n');
}

export function studentsToXlsxBytes(students = []) {
  const rows = [
    EXPORT_COLUMNS.map(c => c.label),
    ...students.map(s => EXPORT_COLUMNS.map(c => {
      const raw = c.key === 'nama' ? normalizeStudentName(s[c.key]) : String(s[c.key] ?? '');
      return sanitizeSpreadsheetCell(raw);
    }))
  ];
  return buildXlsxBytes(rows, 'Data Peserta Ujian');
}

function getTemplateSampleMeta(jenjangId = 'SMA') {
  const norm = normalizeJenjangId(jenjangId);
  if (norm === 'SD') {
    return { tingkat: 'Kelas 6', kelas: '6A', jurusan: '', birthYear: '2014' };
  }
  if (norm === 'SMP') {
    return { tingkat: 'Kelas 9', kelas: '9A', jurusan: '', birthYear: '2011' };
  }
  if (norm === 'SMK') {
    return { tingkat: 'Kelas 12', kelas: 'XII TKJ 1', jurusan: 'Teknik Komputer & Jaringan', birthYear: '2008' };
  }
  return { tingkat: 'Kelas 11', kelas: 'XI-M1', jurusan: 'Umum', birthYear: '2009' };
}

export function buildStudentTemplateXlsxBytes(jenjangId = 'SMA') {
  const sample = getTemplateSampleMeta(jenjangId);
  const rows = [
    TEMPLATE_COLUMNS.map(c => c.label),
    ['1', '24001', '0081234501', 'AHMAD FAUZI PRATAMA', 'L', 'Jakarta', `${sample.birthYear}-05-14`, sample.tingkat, sample.kelas, sample.jurusan, 'Aktif'],
    ['2', '24002', '0081234502', 'SITI RAHMA PUTRI', 'P', 'Bandung', `${sample.birthYear}-08-22`, sample.tingkat, sample.kelas, sample.jurusan, 'Aktif']
  ];
  return buildXlsxBytes(rows, 'Template Import Siswa');
}

export function buildStudentTemplateCsv(jenjangId = 'SMA') {
  const sample = getTemplateSampleMeta(jenjangId);
  const headerLine = TEMPLATE_COLUMNS.map(c => escapeCsvCell(c.label)).join(';');
  const rows = [
    ['1', '24001', '0081234501', 'AHMAD FAUZI PRATAMA', 'L', 'Jakarta', `${sample.birthYear}-05-14`, sample.tingkat, sample.kelas, sample.jurusan, 'Aktif'],
    ['2', '24002', '0081234502', 'SITI RAHMA PUTRI', 'P', 'Bandung', `${sample.birthYear}-08-22`, sample.tingkat, sample.kelas, sample.jurusan, 'Aktif']
  ].map(r => r.map(escapeCsvCell).join(';'));
  return '\uFEFF' + [headerLine, ...rows].join('\r\n');
}

export function triggerFileDownload(filename, content, mimeType = 'application/octet-stream') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function detectDelimiter(headerChunk) {
  const firstLine = String(headerChunk || '').split(/\r?\n/)[0] || '';
  const tabs = (firstLine.match(/\t/g) || []).length;
  const semis = (firstLine.match(/;/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  if (tabs >= semis && tabs >= commas && tabs > 0) return '\t';
  if (semis >= commas && semis > 0) return ';';
  return ',';
}

/**
 * Parser matriks CSV yang mendukung sel berisi karakter baris baru di dalam tanda kutip ("...").
 */
export function parseCsvToMatrix(rawText) {
  const clean = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  const delimiter = detectDelimiter(clean);
  const rows = [];
  let currentRow = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      currentRow.push(cur.trim());
      cur = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      currentRow.push(cur.trim());
      cur = '';
      if (currentRow.some(c => c !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
    } else {
      cur += ch;
    }
  }

  currentRow.push(cur.trim());
  if (currentRow.some(c => c !== '')) {
    rows.push(currentRow);
  }
  return rows;
}

const HEADER_ALIASES = {
  'no urut dapodik': 'noUrutDapodik',
  'no urut': 'noUrutDapodik',
  'nomor urut': 'noUrutDapodik',
  'urut dapodik': 'noUrutDapodik',
  'no': 'noUrutDapodik',
  'nis': 'nis',
  'nisn': 'nisn',
  'nama': 'nama',
  'nama lengkap': 'nama',
  'nama siswa': 'nama',
  'nama peserta': 'nama',
  'jk': 'jk',
  'jenis kelamin': 'jk',
  'l/p': 'jk',
  'tempat lahir': 'tempatLahir',
  'tanggal lahir': 'tanggalLahir',
  'tgl lahir': 'tanggalLahir',
  'jenjang': 'jenjang',
  'tingkat': 'tingkat',
  'kelas': 'kelas',
  'rombel': 'kelas',
  'jurusan': 'jurusan',
  'peminatan': 'jurusan',
  'kompetensi keahlian': 'jurusan',
  'status': 'status'
};

export function mapMatrixToStudents(matrix, defaultJenjang = 'SMA') {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { students: [], errors: ['File tidak memiliki baris data siswa.'] };
  }

  const safeDefaultJenjang = normalizeJenjangId(defaultJenjang);
  const mappedKeys = matrix[0].map(h => {
    const normalized = String(h || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const key = HEADER_ALIASES[normalized] || '';
    return ALLOWED_IMPORT_KEYS.has(key) ? key : '';
  });

  const students = [];
  const errors = [];

  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i];
    if (!cells || cells.every(c => !String(c || '').trim())) continue;

    const obj = { jenjang: safeDefaultJenjang, status: 'Aktif' };
    mappedKeys.forEach((key, idx) => {
      if (!key) return;
      if (cells[idx] !== undefined && String(cells[idx]).trim() !== '') {
        obj[key] = String(cells[idx]).trim();
      }
    });

    obj.nama = normalizeStudentName(obj.nama);
    obj.nisn = String(obj.nisn || '').trim();
    obj.jenjang = normalizeJenjangId(obj.jenjang || safeDefaultJenjang);
    if (obj.kelas) {
      obj.kelas = normalizeRombelName(obj.kelas);
    }

    if (obj.nama === 'NAMA LENGKAP' && obj.nisn.toLowerCase() === 'nisn') {
      continue;
    }

    if (obj.tanggalLahir) {
      obj.tanggalLahir = normalizeExcelDate(obj.tanggalLahir);
    }
    if (!obj.noUrutDapodik) {
      obj.noUrutDapodik = String(i);
    } else {
      obj.noUrutDapodik = String(obj.noUrutDapodik).replace(/\D/g, '') || String(i);
    }

    if (!obj.nama) {
      errors.push(`Baris ${i + 1}: Nama siswa kosong.`);
      continue;
    }
    if (!isValidNisn(obj.nisn)) {
      errors.push(`Baris ${i + 1} (${obj.nama}): NISN "${obj.nisn || '-'}" wajib tepat 10 digit angka.`);
      continue;
    }

    students.push(obj);
  }

  return { students, errors };
}

export function parseCsvStudents(rawText, defaultJenjang = 'SMA') {
  const matrix = parseCsvToMatrix(rawText);
  if (matrix.length < 2) return [];
  return mapMatrixToStudents(matrix, defaultJenjang).students;
}

export async function readSpreadsheetMatrix(file) {
  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.xlsx')) {
    const buf = await file.arrayBuffer();
    return parseXlsxBuffer(buf);
  }

  const text = await file.text();
  return parseCsvToMatrix(text);
}

export async function parseSpreadsheetFile(file, defaultJenjang = 'SMA') {
  const matrix = await readSpreadsheetMatrix(file);
  if (matrix.length === 0) return { students: [], errors: ['File kosong.'] };
  if (matrix.length < 2) return { students: [], errors: ['Minimal harus ada baris header dan 1 baris data.'] };
  return mapMatrixToStudents(matrix, defaultJenjang);
}
