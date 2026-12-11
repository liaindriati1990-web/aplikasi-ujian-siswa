/**
 * appStore.js
 * Store reaktif terpusat untuk state aplikasi, autentikasi, tema gradien, dan data ujian.
 * Mengamankan resolusi URL Google Apps Script dari parameter query liar.
 */

import { APP_CONFIG } from '../config/app.config.js';
import { isValidGasWebAppUrl } from '../utils/validators.js';

const listeners = new Set();

function loadStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function resolveInitialGasUrl() {
  try {
    const saved = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.GAS_URL);
    if (saved !== null) {
      const clean = saved.trim();
      if (isValidGasWebAppUrl(clean)) return clean;
    }
  } catch {
    // ignore in non-browser environment
  }

  const def = String(APP_CONFIG.DEFAULT_GAS_URL || '').trim();
  return isValidGasWebAppUrl(def) ? def : '';
}

const initialGasUrl = resolveInitialGasUrl();

const initialState = {
  gasUrl: initialGasUrl,
  mode: initialGasUrl ? 'gas' : 'demo',
  token: (() => {
    try {
      return localStorage.getItem(APP_CONFIG.STORAGE_KEYS.TOKEN) || '';
    } catch {
      return '';
    }
  })(),
  user: loadStoredJson(APP_CONFIG.STORAGE_KEYS.USER, null),
  currentRoute: (() => {
    try {
      return localStorage.getItem(APP_CONFIG.STORAGE_KEYS.ACTIVE_ROUTE) || 'dashboard';
    } catch {
      return 'dashboard';
    }
  })(),
  printTab: 'penomoran',
  roomSubTab: 'generate-ruang',
  examTab: 'tata-tertib',
  settingsTab: 'sekolah',
  loading: false,
  bootstrapped: false,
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
  students: [],
  exam: {
    rules: [],
    seating: [],
    schedules: [],
    supervisors: [],
    supervisorSchedules: [],
    attendance: []
  },
  examArchives: [],
  users: []
};

let state = { ...initialState };

/**
 * Menjaga agar state.exam.seating selalu mencerminkan penempatan ruang & kursi terbaru dari SSOT students.
 */
export function syncSeatingStateWithStudents(seatingList = [], students = []) {
  const roomSet = new Set();
  (seatingList || []).forEach(d => { if (d && d.ruang) roomSet.add(d.ruang); });
  (students || []).forEach(s => {
    if (s && s.ruang && (s.status || 'Aktif') !== 'Nonaktif') {
      roomSet.add(String(s.ruang).trim());
    }
  });

  const sortedRooms = [...roomSet].sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
  return sortedRooms.map(ruang => {
    const prev = (seatingList || []).find(d => d.ruang === ruang) || {};
    const assignments = {};
    (students || []).forEach(s => {
      if ((s.status || 'Aktif') === 'Nonaktif') return;
      if (String(s.ruang || '').trim() === ruang && String(s.noKursi || '').trim()) {
        assignments[String(s.noKursi).trim()] = s.id;
      }
    });
    const maxSeat = Object.keys(assignments).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
    const cols = Math.max(2, Number(prev.cols || 4));
    const rows = Math.max(Number(prev.rows || 5), Math.ceil(maxSeat / cols) || 5);
    return {
      ruang,
      namaRuang: prev.namaRuang || ruang,
      rows,
      cols,
      layoutType: prev.layoutType || 'regular',
      deskGap: prev.deskGap || 'single',
      assignments,
      updatedAt: prev.updatedAt || ''
    };
  });
}

export const appStore = {
  getState() {
    return state;
  },

  setState(patch) {
    state = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
    if (state.settings && state.settings.themeId) {
      applyThemeToDocument(state.settings.themeId, state.settings.landingOverlayOpacity);
    }
    listeners.forEach(fn => fn(state));
  },

  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  setAuth(token, user) {
    try {
      if (token) {
        localStorage.setItem(APP_CONFIG.STORAGE_KEYS.TOKEN, token);
        localStorage.setItem(APP_CONFIG.STORAGE_KEYS.USER, JSON.stringify(user));
      } else {
        localStorage.removeItem(APP_CONFIG.STORAGE_KEYS.TOKEN);
        localStorage.removeItem(APP_CONFIG.STORAGE_KEYS.USER);
      }
    } catch {
      // ignore in non-browser environment
    }
    if (!token) {
      this.setState({
        token: '',
        user: null,
        examArchives: [],
        users: [],
        bootstrapped: false,
        loading: false
      });
    } else {
      this.setState({ token, user });
    }
  },

  setGasUrl(url) {
    const clean = String(url || '').trim();
    if (!isValidGasWebAppUrl(clean)) {
      throw new Error('URL Google Apps Script tidak valid (harus diawali https://script.google.com/macros/s/ dan diakhiri /exec).');
    }
    try {
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.GAS_URL, clean);
    } catch {
      // ignore
    }
    this.setState({
      gasUrl: clean,
      mode: clean ? 'gas' : 'demo'
    });
  },

  setRoute(route) {
    try {
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.ACTIVE_ROUTE, route);
    } catch {
      // ignore
    }
    this.setState({ currentRoute: route });
  }
};

export function applyThemeToDocument(themeId, overlayOpacity = '0.72') {
  if (typeof document === 'undefined') return;
  const allowed = ['ocean-indigo', 'emerald-teal', 'royal-sunset'];
  const safeTheme = allowed.includes(themeId) ? themeId : 'ocean-indigo';
  const num = Number(overlayOpacity);
  const safeOpacity = Number.isFinite(num) ? Math.min(0.95, Math.max(0.2, num)) : 0.72;
  document.documentElement.setAttribute('data-theme', safeTheme);
  document.documentElement.style.setProperty('--landing-overlay', String(safeOpacity));
}
