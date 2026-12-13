/**
 * dom.js
 * Helper utilitas DOM, escaping XSS aman, anti-CSV formula injection, dan pemformat tanggal Indonesia bebas geser timezone.
 */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const MONTHS_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export function formatDateIndo(isoOrText) {
  const raw = String(isoOrText ?? '').trim();
  if (!raw) return '-';

  // Parse langsung YYYY-MM-DD tanpa new Date() agar tidak mundur 1 hari karena konversi UTC
  const ymd = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const monthIdx = Number(ymd[2]) - 1;
    const day = Number(ymd[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${day} ${MONTHS_INDO[monthIdx]} ${year}`;
    }
  }

  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return `${d.getDate()} ${MONTHS_INDO[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTimeIndo(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Menetralkan potensi CSV/Excel Formula Injection pada sel ekspor.
 */
export function sanitizeSpreadsheetCell(value) {
  const str = String(value ?? '');
  if (/^[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Mengembalikan jabatan penandatangan kartu & dokumen ujian,
 * menggantikan default lama "Kepala Sekolah" menjadi "Ketua Panitia Ujian".
 */
export function resolveSignerTitle(settings) {
  const raw = String((settings && settings.jabatanPenandatangan) || '').trim();
  if (!raw || /^kepala\s+sekolah(\s*\/\s*tk)?$/i.test(raw)) {
    return 'Ketua Panitia Ujian';
  }
  return raw;
}

export const DAYS_INDO = [
  'Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'
];

const BASIC_WORDS_INDO = [
  'nol', 'satu', 'dua', 'tiga', 'empat', 'lima',
  'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'
];

/**
 * Mengonversi bilangan bulat (0 - 999999) menjadi teks terbilang bahasa Indonesia baku.
 */
export function numberToIndonesianWords(num) {
  const n = Math.floor(Number(num));
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 12) return BASIC_WORDS_INDO[n];
  if (n < 20) return `${BASIC_WORDS_INDO[n - 10]} belas`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const rest = n % 10;
    return `${BASIC_WORDS_INDO[tens]} puluh${rest ? ` ${numberToIndonesianWords(rest)}` : ''}`;
  }
  if (n < 200) {
    const rest = n - 100;
    return `seratus${rest ? ` ${numberToIndonesianWords(rest)}` : ''}`;
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    return `${BASIC_WORDS_INDO[hundreds]} ratus${rest ? ` ${numberToIndonesianWords(rest)}` : ''}`;
  }
  if (n < 2000) {
    const rest = n - 1000;
    return `seribu${rest ? ` ${numberToIndonesianWords(rest)}` : ''}`;
  }
  if (n < 1000000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    return `${numberToIndonesianWords(thousands)} ribu${rest ? ` ${numberToIndonesianWords(rest)}` : ''}`;
  }
  return String(n);
}

/**
 * Mengurai tanggal YYYY-MM-DD menjadi bagian hari, tanggal, bulan, dan tahun (terbilang).
 */
export function getDatePartsIndo(ymdOrIso) {
  const raw = String(ymdOrIso || '').trim();
  if (!raw) return null;
  const ymd = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let d = null;
  if (ymd) {
    const year = Number(ymd[1]);
    const monthIdx = Number(ymd[2]) - 1;
    const day = Number(ymd[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      d = new Date(year, monthIdx, day);
    }
  } else {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) d = parsed;
  }
  if (!d || Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  return {
    dayName: DAYS_INDO[d.getDay()],
    day: d.getDate(),
    dayPadded: String(d.getDate()).padStart(2, '0'),
    monthName: MONTHS_INDO[d.getMonth()],
    year,
    yearWords: numberToIndonesianWords(year)
  };
}

export function getDayNameIndo(ymdOrIso) {
  const parts = getDatePartsIndo(ymdOrIso);
  return parts ? parts.dayName : '';
}
