/**
 * rombels.config.js
 * Daftar rombel kelas standar SLTA/SMA serta utilitas normalisasi penulisan nama rombel
 * dan penggabungan rombel aktual dari data siswa sesuai jenjang aktif.
 */

export const STANDARD_ROMBELS = [
  'X-M1',
  'X-M2',
  'XI-M1',
  'XI-M2',
  'XII-M1',
  'XII-M2'
];

/**
 * Menormalkan variasi penulisan 6 rombel utama SMA (mis. "X M1" atau "XM2" -> "X-M1" / "X-M2")
 * sambil membiarkan nama kelas kustom lainnya (mis. "6A", "9B", "XII TKJ 1") tetap utuh.
 */
export function normalizeRombelName(value) {
  const raw = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  const match = raw.match(/^(XII|XI|X)[\s\-_.]*M[\s\-_.]*([12])$/i);
  if (match) {
    return `${match[1].toUpperCase()}-M${match[2]}`;
  }
  return raw;
}

/**
 * Mengambil daftar rombel unik secara aktual langsung dari data siswa di database Spreadsheet.
 */
export function getMergedRombelList(students = []) {
  const studentClasses = [];
  const seenStudent = new Set();

  (students || []).forEach(s => {
    const k = normalizeRombelName(s && s.kelas);
    if (k && !seenStudent.has(k)) {
      seenStudent.add(k);
      studentClasses.push(k);
    }
  });

  return studentClasses.sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
}
