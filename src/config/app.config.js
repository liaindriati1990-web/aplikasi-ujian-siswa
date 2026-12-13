/**
 * app.config.js
 * Konfigurasi inti aplikasi frontend (GitHub Pages + Google Apps Script).
 */

export const APP_CONFIG = {
  APP_NAME: 'SiapUjian',
  APP_TAGLINE: 'Sistem Administrasi dan Pencetakan Kartu Ujian Sekolah Terpadu',
  APP_VERSION: '2.1.0',

  // Tempelkan URL Web App Google Apps Script (/exec) di sini jika ingin langsung terhubung untuk pengguna GitHub Pages.
  // Contoh: 'https://script.google.com/macros/s/AKfycb.../exec'
  // Jika dibiarkan kosong (''), aplikasi berjalan dalam Mode Demo Lokal (atau memakai URL yang disimpan di Pengaturan Sekolah).
  DEFAULT_GAS_URL: 'https://script.google.com/macros/s/AKfycbzAnrsjZvUumKGCGUR_hbAzHaSyB_QTmzLFsU08jVf5TZhtRPjp8rXwjrjwwColttxN/exec',

  MAX_STUDENT_PHOTO_LENGTH: 38000, // Aman di bawah batas 50.000 karakter per sel Google Sheets
  MAX_ASSET_DATA_URL_LENGTH: 900000,

  STORAGE_KEYS: {
    GAS_URL: 'aku_gas_web_app_url',
    TOKEN: 'aku_auth_token',
    USER: 'aku_auth_user',
    DEMO_DB: 'aku_demo_database_v2',
    ACTIVE_ROUTE: 'aku_active_route'
  },

  // Rasio & dimensi presisi sesuai spesifikasi
  CROP_SPECS: {
    logoInstansi: {
      title: 'Potong Logo Instansi (1:1)',
      subtitle: 'Sesuaikan bidang logo instansi, dinas, atau yayasan dengan rasio persegi 1:1.',
      aspectRatio: 1,
      ratioLabel: '1 : 1 (Persegi)',
      outputWidth: 320,
      outputHeight: 320,
      mimeType: 'image/png',
      quality: 0.9,
      guideType: 'square'
    },
    logoSekolah: {
      title: 'Potong Logo Sekolah (1:1)',
      subtitle: 'Sesuaikan bidang logo sekolah atau madrasah dengan rasio persegi 1:1.',
      aspectRatio: 1,
      ratioLabel: '1 : 1 (Persegi)',
      outputWidth: 320,
      outputHeight: 320,
      mimeType: 'image/png',
      quality: 0.9,
      guideType: 'square'
    },
    cardBgFront: {
      title: 'Potong Latar Belakang Kartu Depan (8,5 cm × 5,5 cm Lanskap)',
      subtitle: 'Rasio terkunci lanskap 8,5 cm × 5,5 cm. Pastikan bagian utama tidak menutupi kop kartu.',
      aspectRatio: 8.5 / 5.5,
      ratioLabel: '8,5 cm × 5,5 cm (Lanskap)',
      outputWidth: 1020,
      outputHeight: 660,
      mimeType: 'image/jpeg',
      quality: 0.84,
      guideType: 'card-front'
    },
    cardBgBack: {
      title: 'Potong Latar Belakang Kartu Belakang (8,5 cm × 5,5 cm Lanskap)',
      subtitle: 'Rasio terkunci lanskap 8,5 cm × 5,5 cm untuk sisi belakang kartu peserta ujian.',
      aspectRatio: 8.5 / 5.5,
      ratioLabel: '8,5 cm × 5,5 cm (Lanskap)',
      outputWidth: 1020,
      outputHeight: 660,
      mimeType: 'image/jpeg',
      quality: 0.84,
      guideType: 'card-back'
    },
    landingBg: {
      title: 'Potong Latar Belakang Halaman Utama',
      subtitle: 'Sesuaikan bidang gambar latar halaman utama dengan rasio 16:9.',
      aspectRatio: 16 / 9,
      ratioLabel: '16 : 9 (Layar Lebar)',
      outputWidth: 1440,
      outputHeight: 810,
      mimeType: 'image/jpeg',
      quality: 0.8,
      guideType: 'landing'
    },
    studentPhoto: {
      title: 'Potong Pas Foto Peserta Ujian (3:4)',
      subtitle: 'Sesuaikan pas foto peserta dengan rasio 3:4 agar ringan disimpan dan jelas saat dicetak.',
      aspectRatio: 3 / 4,
      ratioLabel: '3 : 4 (Pas Foto)',
      outputWidth: 240,
      outputHeight: 320,
      mimeType: 'image/jpeg',
      quality: 0.78,
      guideType: 'portrait'
    }
  }
};
