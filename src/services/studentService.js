/**
 * studentService.js
 * Layanan CRUD siswa (Single Source of Truth), import massal, generator Nomor Ujian,
 * dan penyebaran per rombel ke semua ruang secara anti-berdekatan.
 */

import { apiRequest } from './apiClient.js';
import { appStore, syncSeatingStateWithStudents } from '../store/appStore.js';
import { STANDARD_ROOMS } from '../config/rooms.config.js';
import { assertValidStudentPayload } from '../utils/validators.js';

export const EXAM_CODE_OPTIONS = [
  { code: 'STS', label: 'STS — Sumatif Tengah Semester' },
  { code: 'SAS', label: 'SAS — Sumatif Akhir Semester' },
  { code: 'SAT', label: 'SAT — Sumatif Akhir Tahun' },
  { code: 'ASAS', label: 'ASAS — Asesmen Sumatif Akhir Semester' },
  { code: 'US', label: 'US — Ujian Sekolah' }
];

export const SEMESTER_OPTIONS = [
  { value: '1', label: '1 — Semester Ganjil' },
  { value: '2', label: '2 — Semester Genap' }
];

const ROMAN_GRADES = {
  XIII: 13,
  XII: 12,
  XI: 11,
  IX: 9,
  VIII: 8,
  VII: 7,
  VI: 6,
  IV: 4,
  V: 5,
  III: 3,
  II: 2,
  I: 1,
  X: 10
};

/**
 * Mengekstrak level/tingkat numerik dari nama kelas atau tingkat (SD 1-6, SMP 7-9, SLTA 10-13).
 */
export function extractClassGradeRank(kelas = '', tingkat = '') {
  const sources = [String(kelas || '').trim(), String(tingkat || '').trim()];
  for (const src of sources) {
    if (!src) continue;
    const prefixRoman = src.match(/^(XIII|XII|XI|X)(?=[\s\-_.]|$|M\d)/i);
    if (prefixRoman) {
      const val = ROMAN_GRADES[prefixRoman[1].toUpperCase()];
      if (val) return val;
    }
    const romanMatch = src.match(/\b(XIII|XII|XI|IX|VIII|VII|VI|IV|III|II|I|X|V)\b/i);
    if (romanMatch) {
      const val = ROMAN_GRADES[romanMatch[1].toUpperCase()];
      if (val) return val;
    }
    const numMatch = src.match(/(\d+)/);
    if (numMatch) {
      return Number(numMatch[1]);
    }
  }
  return 0;
}

export function formatExamNumber(examCode = 'SAS', examYear = '2027', semester = '2', seqNumber = 1) {
  const code = String(examCode || 'SAS').trim().toUpperCase();
  const year = String(examYear || new Date().getFullYear()).trim();
  const sem = String(semester || '1').trim();
  const num = Math.max(1, Math.floor(Number(seqNumber) || 1));
  const padded = String(num).padStart(3, '0');
  return `${code}-${year}-${sem}-${padded}`;
}

function updateStoreStudents(students) {
  const currentExam = appStore.getState().exam;
  appStore.setState({
    students,
    exam: {
      ...currentExam,
      seating: syncSeatingStateWithStudents(currentExam.seating, students)
    }
  });
}

export function resolveAdjacencyGroupKey(student = {}, groupBy = 'rombel') {
  if (groupBy === 'jenjang') {
    const rank = extractClassGradeRank(student.kelas, student.tingkat);
    if (rank > 0) return `TINGKAT_${rank}`;
  }
  return String(student.kelas || student.tingkat || 'UMUM').trim().toUpperCase();
}

/**
 * Membagi siswa aktif ke seluruh ruang secara merata & acak per kelompok (rombel atau jenjang tingkat)
 * lalu menyusun kursi agar peserta dari kelompok yang sama berjauhan dan tidak saling berdekatan.
 */
export function distributeStudentsAntiAdjacent(students, options = {}) {
  if (!Array.isArray(students) || students.length === 0) {
    return { updatedStudents: [], seatingConfigs: [], adjacentOrthoConflicts: 0, maxOccupancy: 0 };
  }

  const {
    roomNames = STANDARD_ROOMS,
    cols = 4,
    rows: minRows = 5,
    sesi = '',
    groupBy = 'rombel',
    randomize = true,
    randomFn = Math.random
  } = options;

  const activeStudents = [];
  const inactiveStudents = [];
  students.forEach(s => {
    if (String(s.status || 'Aktif') === 'Nonaktif') {
      inactiveStudents.push({ ...s, noPeserta: '', ruang: '', noKursi: '' });
    } else {
      activeStudents.push({ ...s });
    }
  });

  if (activeStudents.length === 0) {
    return {
      updatedStudents: inactiveStudents,
      seatingConfigs: [],
      adjacentOrthoConflicts: 0,
      adjacentDiagConflicts: 0,
      impossibleRooms: [],
      maxOccupancy: 0
    };
  }

  const activeRooms = roomNames.length > 0 ? [...roomNames] : [...STANDARD_ROOMS];
  const roomCount = activeRooms.length;
  const maxPerRoom = Math.ceil(activeStudents.length / roomCount);
  const colsNum = Math.max(2, Number(cols) || 4);
  const rowsNum = Math.max(Number(minRows) || 5, Math.ceil(maxPerRoom / colsNum));
  const rng = typeof randomFn === 'function' ? randomFn : Math.random;

  const shuffleInPlace = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  };

  const rombelGroups = new Map();
  activeStudents.forEach(s => {
    const key = resolveAdjacencyGroupKey(s, groupBy);
    if (!rombelGroups.has(key)) rombelGroups.set(key, []);
    rombelGroups.get(key).push(s);
  });

  const sortedRombels = [...rombelGroups.keys()].sort((a, b) =>
    a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
  );
  if (randomize) {
    shuffleInPlace(sortedRombels);
  }

  const roomBuckets = activeRooms.map(() => []);
  let roomCursor = randomize ? Math.floor(rng() * roomCount) : 0;

  sortedRombels.forEach(rombelKey => {
    const list = rombelGroups.get(rombelKey);
    if (randomize) {
      shuffleInPlace(list);
    } else {
      list.sort((a, b) => {
        if (a.noPeserta && b.noPeserta) {
          return String(a.noPeserta).localeCompare(String(b.noPeserta), 'id', { numeric: true });
        }
        return String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
      });
    }
    list.forEach(student => {
      roomBuckets[roomCursor % roomCount].push(student);
      roomCursor++;
    });
  });

  const updatedStudents = [];
  const seatingConfigs = [];
  let adjacentOrthoConflicts = 0;
  let adjacentDiagConflicts = 0;
  const impossibleRooms = [];
  let maxOccupancy = 0;

  const incidentScore = (arr, rombelArr, pos, len) => {
    const key = arr[pos];
    if (!key) return 0;
    const rKey = rombelArr[pos];
    const r = Math.floor(pos / colsNum);
    const c = pos % colsNum;
    let score = 0;

    // 1. Orthogonal langsung (kiri, kanan, depan, belakang) - wajib 0 bila memungkinkan
    if (c > 0 && arr[pos - 1] === key) score += 1000;
    if (c + 1 < colsNum && pos + 1 < len && arr[pos + 1] === key) score += 1000;
    if (r > 0 && arr[pos - colsNum] === key) score += 1000;
    if (pos + colsNum < len && arr[pos + colsNum] === key) score += 1000;

    // 2. Diagonal langsung (serong depan/belakang)
    const addDiag = (nPos) => {
      if (arr[nPos] === key) {
        score += 100;
        if (rombelArr[nPos] === rKey) score += 30;
      }
    };
    if (r > 0 && c > 0) addDiag(pos - colsNum - 1);
    if (r > 0 && c + 1 < colsNum) addDiag(pos - colsNum + 1);
    if (c > 0 && pos + colsNum - 1 < len) addDiag(pos + colsNum - 1);
    if (c + 1 < colsNum && pos + colsNum + 1 < len) addDiag(pos + colsNum + 1);

    // 3. Jarak 2 kursi horizontal / vertikal agar kelompok sejenis benar-benar berjauhan
    if (c > 1 && arr[pos - 2] === key) score += 10;
    if (c + 2 < colsNum && pos + 2 < len && arr[pos + 2] === key) score += 10;
    if (r > 1 && arr[pos - 2 * colsNum] === key) score += 10;
    if (pos + 2 * colsNum < len && arr[pos + 2 * colsNum] === key) score += 10;

    return score;
  };

  const evaluateRoom = (arr, rombelArr) => {
    let ortho = 0;
    let diag = 0;
    let rombelDiag = 0;
    let dist2 = 0;
    const len = arr.length;
    for (let pos = 0; pos < len; pos++) {
      const key = arr[pos];
      if (!key) continue;
      const rKey = rombelArr[pos];
      const c = pos % colsNum;
      if (c + 1 < colsNum && pos + 1 < len && arr[pos + 1] === key) ortho++;
      if (pos + colsNum < len && arr[pos + colsNum] === key) ortho++;
      if (c > 0 && pos + colsNum - 1 < len && arr[pos + colsNum - 1] === key) {
        diag++;
        if (rombelArr[pos + colsNum - 1] === rKey) rombelDiag++;
      }
      if (c + 1 < colsNum && pos + colsNum + 1 < len && arr[pos + colsNum + 1] === key) {
        diag++;
        if (rombelArr[pos + colsNum + 1] === rKey) rombelDiag++;
      }
      if (c + 2 < colsNum && pos + 2 < len && arr[pos + 2] === key) dist2++;
      if (pos + 2 * colsNum < len && arr[pos + 2 * colsNum] === key) dist2++;
    }
    return { ortho, diag, score: ortho * 1000 + diag * 100 + rombelDiag * 30 + dist2 * 10 };
  };

  const hillClimb = (seqStudents, seqKeys, seqRombels) => {
    const len = seqKeys.length;
    let improved = true;
    let passes = 0;
    while (improved && passes < 35) {
      improved = false;
      passes++;
      for (let i = 0; i < len - 1; i++) {
        for (let j = i + 1; j < len; j++) {
          if (seqKeys[i] === seqKeys[j]) continue;
          const before = incidentScore(seqKeys, seqRombels, i, len) + incidentScore(seqKeys, seqRombels, j, len);
          const tmpK = seqKeys[i];
          const tmpR = seqRombels[i];
          seqKeys[i] = seqKeys[j];
          seqKeys[j] = tmpK;
          seqRombels[i] = seqRombels[j];
          seqRombels[j] = tmpR;
          const after = incidentScore(seqKeys, seqRombels, i, len) + incidentScore(seqKeys, seqRombels, j, len);
          if (after < before) {
            const tmpS = seqStudents[i];
            seqStudents[i] = seqStudents[j];
            seqStudents[j] = tmpS;
            improved = true;
          } else {
            seqKeys[j] = seqKeys[i];
            seqKeys[i] = tmpK;
            seqRombels[j] = seqRombels[i];
            seqRombels[i] = tmpR;
          }
        }
      }
    }
  };

  const layoutMode = groupBy === 'jenjang' ? 'anti-adjacent-jenjang' : 'anti-adjacent';

  activeRooms.forEach((roomName, rIdx) => {
    const bucket = roomBuckets[rIdx];
    maxOccupancy = Math.max(maxOccupancy, bucket.length);
    const queues = new Map();
    bucket.forEach(s => {
      const key = resolveAdjacencyGroupKey(s, groupBy);
      if (!queues.has(key)) queues.set(key, []);
      queues.get(key).push(s);
    });

    for (const [rombelKey, q] of queues.entries()) {
      if (q.length > Math.ceil(bucket.length / 2)) {
        impossibleRooms.push({ roomName, rombelKey, count: q.length, total: bucket.length });
      }
    }

    const grid = Array.from({ length: rowsNum }, () => new Array(colsNum).fill(null));
    const greedyStudents = [];
    const greedyKeys = [];
    const greedyRombels = [];

    for (let seatIdx = 0; seatIdx < bucket.length; seatIdx++) {
      const r = Math.floor(seatIdx / colsNum);
      const c = seatIdx % colsNum;
      const left = c > 0 ? grid[r][c - 1] : null;
      const top = r > 0 ? grid[r - 1][c] : null;
      const topLeft = (r > 0 && c > 0) ? grid[r - 1][c - 1] : null;
      const topRight = (r > 0 && c + 1 < colsNum) ? grid[r - 1][c + 1] : null;
      const left2 = c > 1 ? grid[r][c - 2] : null;
      const top2 = r > 1 ? grid[r - 2][c] : null;

      let bestKey = null;
      let bestScore = Infinity;
      let bestRemaining = -1;

      for (const [rombelKey, q] of queues.entries()) {
        if (q.length === 0) continue;
        const ortho = (rombelKey === left ? 1 : 0) + (rombelKey === top ? 1 : 0);
        const diag = (rombelKey === topLeft ? 1 : 0) + (rombelKey === topRight ? 1 : 0);
        const dist2 = (rombelKey === left2 ? 1 : 0) + (rombelKey === top2 ? 1 : 0);
        const score = ortho * 1000 + diag * 100 + dist2 * 10;

        if (score < bestScore || (score === bestScore && q.length > bestRemaining)) {
          bestScore = score;
          bestRemaining = q.length;
          bestKey = rombelKey;
        }
      }

      if (!bestKey) break;
      const chosenStudent = queues.get(bestKey).shift();
      grid[r][c] = bestKey;
      greedyStudents.push(chosenStudent);
      greedyKeys.push(bestKey);
      greedyRombels.push(resolveAdjacencyGroupKey(chosenStudent, 'rombel'));
    }

    hillClimb(greedyStudents, greedyKeys, greedyRombels);
    let bestLayoutStudents = greedyStudents;
    let bestEval = evaluateRoom(greedyKeys, greedyRombels);

    if (bestEval.score > 0 && greedyStudents.length >= 2) {
      let seed = (randomize ? Math.floor(rng() * 100000) : 1337) + rIdx * 97;
      for (let attempt = 0; attempt < 48 && bestEval.score > 0; attempt++) {
        const candStudents = greedyStudents.slice();
        const candKeys = greedyKeys.slice();
        const candRombels = greedyRombels.slice();
        for (let k = candStudents.length - 1; k > 0; k--) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const m = seed % (k + 1);
          [candStudents[k], candStudents[m]] = [candStudents[m], candStudents[k]];
          [candKeys[k], candKeys[m]] = [candKeys[m], candKeys[k]];
          [candRombels[k], candRombels[m]] = [candRombels[m], candRombels[k]];
        }
        hillClimb(candStudents, candKeys, candRombels);
        const ev = evaluateRoom(candKeys, candRombels);
        if (ev.score < bestEval.score) {
          bestEval = ev;
          bestLayoutStudents = candStudents;
        }
      }
    }

    adjacentOrthoConflicts += bestEval.ortho;
    adjacentDiagConflicts += bestEval.diag;
    const assignments = {};
    bestLayoutStudents.forEach((chosenStudent, seatIdx) => {
      const seatNo = String(seatIdx + 1);
      chosenStudent.ruang = roomName;
      chosenStudent.noKursi = seatNo;
      if (sesi) chosenStudent.sesi = String(sesi);

      assignments[seatNo] = chosenStudent.id;
      updatedStudents.push(chosenStudent);
    });

    seatingConfigs.push({
      ruang: roomName,
      namaRuang: roomName,
      rows: rowsNum,
      cols: colsNum,
      layoutType: layoutMode,
      deskGap: 'single',
      assignments
    });
  });

  return {
    updatedStudents: [...updatedStudents, ...inactiveStudents],
    seatingConfigs,
    adjacentOrthoConflicts,
    adjacentDiagConflicts,
    impossibleRooms,
    maxOccupancy
  };
}

/**
 * Mengevaluasi apakah masih ada peserta dari kelompok yang sama (rombel atau jenjang tingkat)
 * duduk berdekatan pada setiap ruang.
 */
export function evaluateSeatingAdjacency(rows = [], seatingList = [], groupBy = 'rombel') {
  const byRoom = new Map();
  (rows || []).forEach(r => {
    const st = r.student || r;
    const ruang = r.ruang !== undefined ? r.ruang : st.ruang;
    const noKursi = r.noKursi !== undefined ? r.noKursi : st.noKursi;
    if (!ruang || !noKursi) return;
    if (!byRoom.has(ruang)) byRoom.set(ruang, []);
    byRoom.get(ruang).push({
      seat: Number(noKursi) || 0,
      groupKey: resolveAdjacencyGroupKey(st, groupBy)
    });
  });

  let ortho = 0;
  let diag = 0;

  byRoom.forEach((list, ruang) => {
    const cfg = (seatingList || []).find(s => s.ruang === ruang) || {};
    const colsNum = Math.max(2, Number(cfg.cols || 4));
    const gridMap = new Map();
    list.forEach(item => {
      if (item.seat > 0 && item.groupKey) {
        gridMap.set(item.seat, item.groupKey);
      }
    });

    gridMap.forEach((groupKey, seat) => {
      const idx = seat - 1;
      const c = idx % colsNum;
      if (c + 1 < colsNum && gridMap.get(seat + 1) === groupKey) ortho++;
      if (gridMap.get(seat + colsNum) === groupKey) ortho++;
      if (c > 0 && gridMap.get(seat + colsNum - 1) === groupKey) diag++;
      if (c + 1 < colsNum && gridMap.get(seat + colsNum + 1) === groupKey) diag++;
    });
  });

  return { ortho, diag };
}

export const studentService = {
  async saveStudent(student) {
    const valid = assertValidStudentPayload(student);
    const students = await apiRequest('saveStudent', valid);
    updateStoreStudents(students);
    return students;
  },

  async importStudents(studentsPayload, mode = 'merge') {
    const validated = studentsPayload.map(assertValidStudentPayload);
    const students = await apiRequest('importStudents', { students: validated, mode });
    updateStoreStudents(students);
    return students;
  },

  async deleteStudents(ids) {
    const students = await apiRequest('deleteStudent', { ids });
    updateStoreStudents(students);
    return students;
  },

  async bulkUpdateStudents(studentsUpdates) {
    const students = await apiRequest('bulkUpdateStudents', { students: studentsUpdates });
    updateStoreStudents(students);
    return students;
  },

  async saveExamNumbering(payload) {
    const res = await apiRequest('saveExamNumbering', payload);
    const current = appStore.getState();
    appStore.setState({
      students: res.students || current.students,
      settings: res.settings ? { ...current.settings, ...res.settings } : current.settings,
      exam: {
        ...current.exam,
        seating: res.seating || syncSeatingStateWithStudents(current.exam.seating, res.students || current.students)
      },
      examArchives: res.examArchives || current.examArchives || []
    });
    return res;
  },

  async saveExamRooms(payload) {
    const res = await apiRequest('saveExamRooms', payload);
    const current = appStore.getState();
    appStore.setState({
      students: res.students || current.students,
      exam: {
        ...current.exam,
        seating: res.seating || syncSeatingStateWithStudents(current.exam.seating, res.students || current.students)
      },
      examArchives: res.examArchives || current.examArchives || []
    });
    return res;
  },

  async syncDatabaseViews() {
    return apiRequest('syncDatabaseViews', {});
  }
};

/**
 * Mengurutkan siswa aktif sesuai mode (Abjad A-Z semua siswa, atau per kelas asc/desc lalu abjad).
 */
export function sortActiveStudents(students = [], sortMode = 'per-kelas', classOrder = 'desc') {
  const list = Array.isArray(students) ? students.slice() : [];
  if (sortMode === 'per-abjad') {
    return list.sort((a, b) => {
      const nameCmp = String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' });
      if (nameCmp !== 0) return nameCmp;
      const clsCmp = String(a.kelas || '').localeCompare(String(b.kelas || ''), 'id', { numeric: true, sensitivity: 'base' });
      if (clsCmp !== 0) return clsCmp;
      return String(a.nisn || '').localeCompare(String(b.nisn || ''), 'id');
    });
  }

  return list.sort((a, b) => {
    const rankA = extractClassGradeRank(a.kelas, a.tingkat);
    const rankB = extractClassGradeRank(b.kelas, b.tingkat);
    if (rankA !== rankB) {
      return classOrder === 'asc' ? rankA - rankB : rankB - rankA;
    }

    const clsCmp = String(a.kelas || '').localeCompare(String(b.kelas || ''), 'id', {
      numeric: true,
      sensitivity: 'base'
    });
    if (clsCmp !== 0) return clsCmp;

    return String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' });
  });
}

/**
 * Menghasilkan daftar urutan siswa aktif + Nomor Ujian berurutan tanpa menyentuh pembagian ruang.
 */
export function generateExamNumbers(students = [], options = {}) {
  const {
    sortMode = 'per-kelas',
    classOrder = 'desc',
    examCode = 'SAS',
    examYear = '2026',
    semester = '1',
    startNumber = 1
  } = options;

  const active = [];
  const inactive = [];
  (students || []).forEach(s => {
    if (String(s.status || 'Aktif') === 'Nonaktif') {
      inactive.push({ ...s, noPeserta: '' });
    } else {
      active.push({ ...s });
    }
  });

  const sortedActive = sortActiveStudents(active, sortMode, classOrder);
  const safeStart = Math.max(1, Number(startNumber || 1));
  const orderedActive = sortedActive.map((s, idx) => ({
    ...s,
    noPeserta: formatExamNumber(examCode, examYear, semester, safeStart + idx)
  }));

  return {
    orderedActive,
    entries: orderedActive.map(s => ({ id: s.id, noPeserta: s.noPeserta })),
    inactive
  };
}

/**
 * Membagi ruang ujian, nomor kursi, dan sesi untuk siswa aktif tanpa mengubah Nomor Ujian.
 */
export function assignExamRooms(students = [], options = {}) {
  const {
    roomSpread = 'anti-adjacent',
    roomPrefix = 'Ruang ',
    startRoomNumber = 1,
    roomCount = 6,
    cols = 4,
    capacityPerRoom = 20,
    sesi = '1'
  } = options;

  const active = [];
  const inactive = [];
  (students || []).forEach(s => {
    if (String(s.status || 'Aktif') === 'Nonaktif') {
      inactive.push({ ...s, ruang: '', noKursi: '' });
    } else {
      active.push({ ...s });
    }
  });

  const safeStart = Math.max(1, Number(startRoomNumber || 1));
  const safeCols = Math.max(2, Number(cols || 4));
  const safeCap = Math.max(1, Number(capacityPerRoom || 20));
  const safeSesi = String(sesi || '1').trim() || '1';

  if (roomSpread === 'anti-adjacent' || roomSpread === 'anti-adjacent-jenjang') {
    const groupBy = roomSpread === 'anti-adjacent-jenjang' ? 'jenjang' : 'rombel';
    const safeCount = Math.max(1, Math.min(30, Number(roomCount || 6)));
    const roomNames = Array.from({ length: safeCount }, (_, i) => `${roomPrefix}${safeStart + i}`);
    const maxPerRoomNeeded = Math.max(safeCap, Math.ceil(active.length / safeCount));
    const minRows = Math.max(2, Math.ceil(maxPerRoomNeeded / safeCols));
    const {
      updatedStudents,
      seatingConfigs,
      adjacentOrthoConflicts,
      adjacentDiagConflicts,
      impossibleRooms,
      maxOccupancy
    } = distributeStudentsAntiAdjacent(active, {
      roomNames,
      cols: safeCols,
      rows: minRows,
      sesi: safeSesi,
      groupBy,
      randomize: options.randomize !== false,
      randomFn: options.randomFn
    });

    const assignments = updatedStudents.map(s => ({
      id: s.id,
      ruang: s.ruang || '',
      noKursi: s.noKursi || '',
      sesi: s.sesi || safeSesi
    }));

    return {
      assignments,
      seatingConfigs,
      adjacentOrthoConflicts,
      adjacentDiagConflicts,
      impossibleRooms,
      maxOccupancy,
      groupBy
    };
  }

  const ordered = active.slice().sort((a, b) => {
    const noA = String(a.noPeserta || '');
    const noB = String(b.noPeserta || '');
    if (noA && noB && noA !== noB) {
      return noA.localeCompare(noB, 'id', { numeric: true, sensitivity: 'base' });
    }
    const clsCmp = String(a.kelas || '').localeCompare(String(b.kelas || ''), 'id', { numeric: true, sensitivity: 'base' });
    if (clsCmp !== 0) return clsCmp;
    return String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' });
  });

  const seatingMap = new Map();
  const assignments = ordered.map((s, idx) => {
    const roomOffset = Math.floor(idx / safeCap);
    const seatNo = String((idx % safeCap) + 1);
    const ruang = `${roomPrefix}${safeStart + roomOffset}`;
    if (!seatingMap.has(ruang)) {
      seatingMap.set(ruang, {
        ruang,
        namaRuang: ruang,
        rows: Math.max(2, Math.ceil(safeCap / safeCols)),
        cols: safeCols,
        layoutType: 'regular',
        deskGap: 'single'
      });
    }
    return {
      id: s.id,
      ruang,
      noKursi: seatNo,
      sesi: safeSesi
    };
  });

  return {
    assignments,
    seatingConfigs: [...seatingMap.values()],
    adjacentOrthoConflicts: 0,
    maxOccupancy: safeCap
  };
}

/**
 * Menghasilkan Nomor Ujian, Ruang Ujian, Nomor Kursi, dan Sesi hanya untuk siswa berstatus Aktif/Susulan.
 */
export function generateExamNumbersAndRooms(students, options = {}) {
  const {
    mode = 'kelas-tertinggi',
    examCode = 'SAS',
    examYear = '2027',
    semester = '2',
    startNumber = 1,
    roomPrefix = 'Ruang ',
    startRoomNumber = 1,
    capacityPerRoom = 20,
    sesi = '1',
    roomSpread = 'sequential',
    roomCount = 6,
    cols = 4
  } = options;

  const active = [];
  const inactive = [];
  students.forEach(s => {
    if (String(s.status || 'Aktif') === 'Nonaktif') {
      inactive.push({ ...s, noPeserta: '', ruang: '', noKursi: '' });
    } else {
      active.push({ ...s });
    }
  });

  if (mode === 'per-abjad') {
    active.sort((a, b) =>
      String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' })
    );
  } else {
    active.sort((a, b) => {
      const rankA = extractClassGradeRank(a.kelas, a.tingkat);
      const rankB = extractClassGradeRank(b.kelas, b.tingkat);
      if (rankA !== rankB) return rankB - rankA;

      const clsCmp = String(a.kelas || '').localeCompare(String(b.kelas || ''), 'id', {
        numeric: true,
        sensitivity: 'base'
      });
      if (clsCmp !== 0) return clsCmp;

      return String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' });
    });
  }

  const safeCap = Math.max(1, Number(capacityPerRoom) || 20);
  const numbered = active.map((s, idx) => {
    const seq = startNumber + idx;
    const noPeserta = formatExamNumber(examCode, examYear, semester, seq);
    const roomOffset = Math.floor(idx / safeCap);
    const seatNumber = (idx % safeCap) + 1;
    const ruang = `${roomPrefix}${startRoomNumber + roomOffset}`;

    return {
      ...s,
      noPeserta,
      ruang,
      noKursi: String(seatNumber),
      sesi: String(sesi || '1')
    };
  });

  if (roomSpread === 'anti-adjacent') {
    const count = Math.max(1, Math.min(30, Number(roomCount) || 6));
    const roomNames = Array.from({ length: count }, (_, i) => `${roomPrefix}${startRoomNumber + i}`);
    const minRows = Math.max(2, Math.ceil(safeCap / Math.max(2, cols)));
    const { updatedStudents } = distributeStudentsAntiAdjacent(numbered, {
      roomNames,
      cols,
      rows: minRows,
      sesi
    });
    return [...updatedStudents, ...inactive];
  }

  return [...numbered, ...inactive];
}
