/**
 * themes.config.js
 * 3 Pilihan Warna Tema Gradien untuk seluruh UI, halaman landing, dan aksen kartu ujian.
 */

export const GRADIENT_THEMES = [
  {
    id: 'ocean-indigo',
    name: 'Samudra Biru',
    subtitle: 'Ocean Indigo — Tegas, Profesional & Modern',
    gradientCss: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 52%, #06b6d4 100%)',
    previewStops: ['#0f172a', '#1d4ed8', '#06b6d4'],
    primaryHex: '#1d4ed8',
    accentHex: '#06b6d4'
  },
  {
    id: 'emerald-teal',
    name: 'Zamrud Nusantara',
    subtitle: 'Emerald Teal — Segar, Tenang & Berwibawa',
    gradientCss: 'linear-gradient(135deg, #064e3b 0%, #059669 52%, #14b8a6 100%)',
    previewStops: ['#064e3b', '#059669', '#14b8a6'],
    primaryHex: '#059669',
    accentHex: '#14b8a6'
  },
  {
    id: 'royal-sunset',
    name: 'Senja Ungu',
    subtitle: 'Royal Sunset — Kreatif, Hangat & Elegan',
    gradientCss: 'linear-gradient(135deg, #3b0764 0%, #7c3aed 52%, #ec4899 100%)',
    previewStops: ['#3b0764', '#7c3aed', '#ec4899'],
    primaryHex: '#7c3aed',
    accentHex: '#ec4899'
  }
];

export function getThemeConfig(themeId) {
  return GRADIENT_THEMES.find(t => t.id === themeId) || GRADIENT_THEMES[0];
}
