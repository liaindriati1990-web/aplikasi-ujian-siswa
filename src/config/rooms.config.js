/**
 * rooms.config.js
 * Daftar ruang ujian standar (Ruang 1 s.d. Ruang 6) serta penggabungan otomatis ruang kustom.
 */

export const STANDARD_ROOMS = [
  'Ruang 1',
  'Ruang 2',
  'Ruang 3',
  'Ruang 4',
  'Ruang 5',
  'Ruang 6'
];

export function getAvailableRooms(students = [], seating = [], extraRooms = []) {
  const set = new Set(STANDARD_ROOMS);
  (students || []).forEach(s => {
    if (s && String(s.ruang || '').trim()) set.add(String(s.ruang).trim());
  });
  (seating || []).forEach(d => {
    if (d && String(d.ruang || '').trim()) set.add(String(d.ruang).trim());
  });
  (extraRooms || []).forEach(r => {
    if (r && String(r).trim()) set.add(String(r).trim());
  });
  return [...set].sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
}
