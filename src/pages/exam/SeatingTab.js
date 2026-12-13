/**
 * SeatingTab.js — Sub-tab Generate Denah Duduk pada Kartu & Nomor -> Pembagian Ruang
 * - Bersumber langsung dari basis data peserta (student.ruang & student.noKursi)
 * - Mendukung penataan otomatis anti-berdekatan jenjang kelas sama (Kelas X, XI, XII terpisah)
 * - Penukaran tempat duduk dua meja langsung tersinkron ke Kartu Peserta dan Daftar Hadir
 */

import { escapeHtml } from '../../utils/dom.js';
import { canEditData } from '../../utils/validators.js';
import { getAvailableRooms } from '../../config/rooms.config.js';
import { examService } from '../../services/examService.js';
import { distributeStudentsAntiAdjacent, resolveAdjacencyGroupKey } from '../../services/studentService.js';
import { appStore } from '../../store/appStore.js';
import { renderKopSurat, triggerPrintHtml } from '../../utils/printHelper.js';
import { showToast } from '../../components/Toast.js';

const ROMBEL_PALETTE = [
  '#dbeafe', '#dcfce7', '#fef3c7', '#fae8ff',
  '#ffe4e6', '#cffafe', '#ede9fe', '#ffedd5'
];

function getRombelTint(kelas, allClasses) {
  if (!kelas) return 'var(--theme-soft-bg)';
  const idx = allClasses.indexOf(kelas);
  return ROMBEL_PALETTE[(idx >= 0 ? idx : 0) % ROMBEL_PALETTE.length];
}

let seatingUiState = {
  selectedRuang: '',
  swapSourceSeat: null,
  draftByRoom: new Map(),
  lastStudentsRef: null
};

function buildRoomBaseline(currentRoom, roomStudents, examSeating = []) {
  const existing = (examSeating || []).find(d => d.ruang === currentRoom) || {};
  const assignments = {};
  let maxSeat = 0;

  roomStudents.forEach((s, idx) => {
    const seatKey = String(s.noKursi || idx + 1).trim();
    assignments[seatKey] = s.id;
    maxSeat = Math.max(maxSeat, Number(seatKey) || 0);
  });

  const cols = Math.max(2, Number(existing.cols || 4));
  const rows = Math.max(Number(existing.rows || 5), Math.ceil(maxSeat / cols) || 5);

  return {
    ruang: currentRoom,
    namaRuang: existing.namaRuang || currentRoom,
    rows,
    cols,
    layoutType: existing.layoutType || 'regular',
    deskGap: existing.deskGap || 'single',
    assignments
  };
}

export function renderSeatingTab(state) {
  if (seatingUiState.lastStudentsRef !== state.students) {
    seatingUiState.draftByRoom.clear();
    seatingUiState.swapSourceSeat = null;
    seatingUiState.lastStudentsRef = state.students;
  }
  const editable = canEditData(state.user);
  const activeStudents = (state.students || []).filter(s => (s.status || 'Aktif') !== 'Nonaktif');
  const allRooms = getAvailableRooms(activeStudents, state.exam.seating || []);

  if (!seatingUiState.selectedRuang || !allRooms.includes(seatingUiState.selectedRuang)) {
    const populated = allRooms.find(r => activeStudents.some(s => s.ruang === r));
    seatingUiState.selectedRuang = populated || allRooms[0] || 'Ruang 1';
  }

  const currentRoom = seatingUiState.selectedRuang;
  const roomStudents = activeStudents.filter(s => s.ruang === currentRoom);
  const hasUnsavedDraft = seatingUiState.draftByRoom.has(currentRoom);
  const activeConfig = hasUnsavedDraft
    ? seatingUiState.draftByRoom.get(currentRoom)
    : buildRoomBaseline(currentRoom, roomStudents, state.exam.seating);

  const totalSeats = Number(activeConfig.rows || 5) * Number(activeConfig.cols || 4);
  const colsCount = Math.max(2, Number(activeConfig.cols || 4));
  const studentMap = new Map(activeStudents.map(s => [s.id, s]));
  const allClasses = [...new Set(activeStudents.map(s => s.kelas).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
  );

  // Deteksi meja bersebelahan langsung (kiri, kanan, depan, belakang) dengan jenjang kelas sama (X, XI, XII)
  const conflictSeatSet = new Set();
  let sameGradeOrthoPairs = 0;
  for (let seat = 1; seat <= totalSeats; seat++) {
    const sid = activeConfig.assignments[String(seat)];
    const occ = sid ? studentMap.get(sid) : null;
    if (!occ) continue;
    const keyA = resolveAdjacencyGroupKey(occ, 'jenjang');
    const idx = seat - 1;
    const colIdx = idx % colsCount;

    if (colIdx + 1 < colsCount) {
      const rightSid = activeConfig.assignments[String(seat + 1)];
      const rightOcc = rightSid ? studentMap.get(rightSid) : null;
      if (rightOcc && resolveAdjacencyGroupKey(rightOcc, 'jenjang') === keyA) {
        conflictSeatSet.add(seat);
        conflictSeatSet.add(seat + 1);
        sameGradeOrthoPairs++;
      }
    }
    if (seat + colsCount <= totalSeats) {
      const bottomSid = activeConfig.assignments[String(seat + colsCount)];
      const bottomOcc = bottomSid ? studentMap.get(bottomSid) : null;
      if (bottomOcc && resolveAdjacencyGroupKey(bottomOcc, 'jenjang') === keyA) {
        conflictSeatSet.add(seat);
        conflictSeatSet.add(seat + colsCount);
        sameGradeOrthoPairs++;
      }
    }
  }

  const seatCells = [];
  for (let seat = 1; seat <= totalSeats; seat++) {
    const sid = activeConfig.assignments[String(seat)];
    const occupant = sid ? studentMap.get(sid) : null;
    const isSelected = seatingUiState.swapSourceSeat === String(seat);
    const hasConflict = Boolean(occupant && conflictSeatSet.has(seat));
    const cellBg = occupant ? getRombelTint(occupant.kelas, allClasses) : '';

    seatCells.push(`
      <div class="seat-cell ${occupant ? 'occupied' : ''} ${isSelected ? 'selected' : ''} ${hasConflict ? 'seat-conflict' : ''}" data-seat="${seat}" style="${cellBg ? `background:${cellBg};` : ''}${editable ? '' : 'cursor:default;'}">
        <div class="seat-number">
          <span>Meja #${seat}</span>
          ${occupant
            ? `<span class="badge badge-neutral" style="background:rgba(255,255,255,0.92);font-size:10px;padding:1px 6px;">${escapeHtml(occupant.kelas || '')}</span>`
            : `<span style="color:var(--text-muted);">Kosong</span>`}
        </div>
        ${occupant ? `
          <div>
            <div style="font-weight:700;font-size:12.5px;line-height:1.25;">${escapeHtml(occupant.nama)}</div>
            <div style="font-size:11px;color:var(--theme-soft-text);margin-top:2px;">${escapeHtml(occupant.noPeserta || 'Belum ada nomor')}</div>
            ${hasConflict ? `<div class="seat-conflict-tag">Berdekatan sejenjang</div>` : ''}
          </div>
        ` : `
          <div style="font-size:11.5px;color:var(--text-muted);text-align:center;">${editable ? 'Pilih untuk memindahkan' : 'Kosong'}</div>
        `}
      </div>
    `);
  }

  return `
    <div class="panel" style="margin-bottom:16px;">
      <div class="panel-header">
        <div>
          <div class="panel-title">Denah Tempat Duduk Ruang Ujian</div>
          <div class="panel-subtitle">
            Data peserta berasal dari halaman <strong>Generate Ruang</strong>. Pilih dua meja secara berurutan untuk menukar tempat duduk peserta.
          </div>
        </div>
        <div class="toolbar-group">
          ${editable && roomStudents.length > 0 ? `
            <button type="button" class="btn btn-soft btn-sm" id="seat-auto-jenjang-btn">Acak Pisah Tingkat (X, XI, XII)</button>
            <button type="button" class="btn btn-secondary btn-sm" id="seat-auto-seq-btn">Susun Urut</button>
            <button type="button" class="btn btn-secondary btn-sm" id="seat-auto-zigzag-btn">Susun Zig-Zag</button>
          ` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="seat-print-btn">Cetak Denah</button>
          ${editable ? `<button type="button" class="btn btn-primary btn-sm" id="seat-save-btn">Simpan Denah &amp; Kursi</button>` : ''}
        </div>
      </div>

      <div class="panel-body">
        ${roomStudents.length > 0 ? (
          sameGradeOrthoPairs === 0
            ? `<div style="margin-bottom:14px;padding:10px 14px;border-radius:10px;background:var(--success-bg);color:#15803d;font-size:12.5px;font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <span>Susunan tempat duduk ideal pada konfigurasi ${colsCount} kolom: tidak ada peserta dari jenjang kelas yang sama (X, XI, maupun XII) duduk berdekatan.</span>
                <span class="badge badge-success">0 Berdekatan Sejenjang</span>
              </div>`
            : `<div style="margin-bottom:14px;padding:10px 14px;border-radius:10px;background:var(--danger-bg);color:#991b1b;font-size:12.5px;font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <span>Terdapat <strong>${sameGradeOrthoPairs}</strong> pasangan peserta pada jenjang kelas yang sama duduk bersebelahan (${colsCount} kolom). Tekan <strong>Acak Pisah Tingkat (X, XI, XII)</strong> untuk menata ulang otomatis.</span>
                <span class="badge badge-danger">${sameGradeOrthoPairs} Berdekatan</span>
              </div>`
        ) : ''}

        ${hasUnsavedDraft && editable ? `
          <div style="margin-bottom:14px;padding:9px 12px;border-radius:8px;background:var(--warning-bg);color:#b45309;font-size:12.5px;font-weight:600;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <span>Posisi kursi atau ukuran susunan meja di ${escapeHtml(currentRoom)} telah diubah. Tekan <strong>Simpan Denah &amp; Kursi</strong> untuk memperbarui Kartu Peserta dan Daftar Hadir.</span>
            <button type="button" class="btn btn-ghost btn-sm" id="seat-discard-draft-btn">Batalkan Perubahan</button>
          </div>
        ` : ''}

        <div class="form-grid-3" style="margin-bottom:18px;">
          <div class="form-group">
            <label class="form-label">Pilih Ruang Ujian</label>
            <select id="seat-room-select" class="form-control">
              ${allRooms.map(r => {
                const cnt = activeStudents.filter(s => s.ruang === r).length;
                return `<option value="${escapeHtml(r)}" ${r === currentRoom ? 'selected' : ''}>${escapeHtml(r)} (${cnt} peserta)</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Label / Nama Ruang Cetak</label>
            <input id="seat-room-label" class="form-control" value="${escapeHtml(activeConfig.namaRuang || currentRoom)}" ${editable ? '' : 'readonly'} />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div class="form-group">
              <label class="form-label">Kolom Meja</label>
              <input id="seat-cols" type="number" min="2" max="8" class="form-control" value="${Number(activeConfig.cols || 4)}" ${editable ? '' : 'readonly'} />
            </div>
            <div class="form-group">
              <label class="form-label">Baris Meja</label>
              <input id="seat-rows" type="number" min="2" max="12" class="form-control" value="${Number(activeConfig.rows || 5)}" ${editable ? '' : 'readonly'} />
            </div>
          </div>
        </div>

        ${roomStudents.length === 0 ? `
          <div style="margin-bottom:16px;padding:14px 16px;border-radius:10px;background:var(--theme-soft-bg);color:var(--theme-soft-text);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px;">
            <span>Belum ada peserta yang ditempatkan di <strong>${escapeHtml(currentRoom)}</strong>. Silakan bagi ruang peserta terlebih dahulu pada tombol <strong>Generate Ruang</strong>.</span>
            <button type="button" class="btn btn-primary btn-sm" id="seat-goto-assign-btn">Buka Generate Ruang</button>
          </div>
        ` : ''}

        <div class="seating-room-board">
          <div class="seating-front-bar">
            <div class="seating-desk-teacher">MEJA PENGAWAS</div>
            <div class="seating-whiteboard">PAPAN TULIS / DEPAN RUANG</div>
            <div class="badge badge-neutral">${roomStudents.length} Peserta di ${escapeHtml(currentRoom)}</div>
          </div>

          <div class="seating-grid" style="grid-template-columns:repeat(${Number(activeConfig.cols || 4)}, minmax(0, 1fr));">
            ${seatCells.join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindSeatingTabEvents(container, state, rerenderTab) {
  const editable = canEditData(state.user);
  const { settings, assets } = state;
  const activeStudents = (state.students || []).filter(s => (s.status || 'Aktif') !== 'Nonaktif');
  const currentRoom = seatingUiState.selectedRuang;
  const roomStudents = activeStudents.filter(s => s.ruang === currentRoom);

  const getWorkingDraft = () => {
    const base = seatingUiState.draftByRoom.get(currentRoom)
      || buildRoomBaseline(currentRoom, roomStudents, state.exam.seating);
    const cols = Math.max(2, Number(container.querySelector('#seat-cols')?.value || base.cols || 4));
    const maxSeat = Object.keys(base.assignments || {}).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
    const minNeededRows = Math.ceil(maxSeat / cols) || 2;
    const rows = Math.max(minNeededRows, Number(container.querySelector('#seat-rows')?.value || base.rows || 5));
    const namaRuang = container.querySelector('#seat-room-label')?.value.trim() || currentRoom;
    return {
      ...base,
      ruang: currentRoom,
      namaRuang,
      rows,
      cols,
      assignments: { ...(base.assignments || {}) }
    };
  };

  container.querySelector('#seat-room-select').addEventListener('change', (e) => {
    seatingUiState.selectedRuang = e.target.value;
    seatingUiState.swapSourceSeat = null;
    rerenderTab();
  });

  const gotoAssignBtn = container.querySelector('#seat-goto-assign-btn');
  if (gotoAssignBtn) {
    gotoAssignBtn.addEventListener('click', () => {
      appStore.setState({ printTab: 'pembagian-ruang', roomSubTab: 'generate-ruang' });
      appStore.setRoute('cetak-kartu');
    });
  }

  container.querySelector('#seat-print-btn').addEventListener('click', async () => {
    const draft = getWorkingDraft();
    const studentMap = new Map(activeStudents.map(s => [s.id, s]));
    const total = draft.rows * draft.cols;

    let boxes = '';
    for (let seat = 1; seat <= total; seat++) {
      const occ = draft.assignments[String(seat)] ? studentMap.get(draft.assignments[String(seat)]) : null;
      boxes += `
        <div class="print-seat-box">
          <div style="font-weight:700;border-bottom:1px solid #cbd5e1;margin-bottom:3px;padding-bottom:2px;">Meja #${seat}</div>
          ${occ
            ? `<div style="font-weight:700;">${escapeHtml(occ.nama)}</div><div style="font-size:7.5pt;">${escapeHtml(occ.noPeserta || '')} • ${escapeHtml(occ.kelas || '')}</div>`
            : `<div style="color:#94a3b8;">- Kosong -</div>`}
        </div>
      `;
    }

    const html = `
      <div class="print-doc">
        ${renderKopSurat(settings, assets)}
        <div class="print-doc-title">
          <h2>DENAH TEMPAT DUDUK PESERTA UJIAN</h2>
          <p>${escapeHtml(draft.namaRuang)} • ${escapeHtml(settings.namaUjian || '')} (${escapeHtml(settings.tahunAjaran || '')})</p>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:stretch;width:100%;box-sizing:border-box;margin-bottom:10px;gap:12px;">
          <div style="border:1.5px solid #0f172a;padding:6px 12px;font-weight:700;font-size:9pt;white-space:nowrap;">MEJA PENGAWAS</div>
          <div style="flex:1;min-width:0;border:1px solid #64748b;padding:6px;text-align:center;font-weight:700;font-size:9pt;background:#f8fafc;">PAPAN TULIS / DEPAN</div>
        </div>
        <div class="print-seating-grid" style="grid-template-columns:repeat(${draft.cols}, minmax(0, 1fr));">
          ${boxes}
        </div>
      </div>
    `;
    await triggerPrintHtml(html);
  });

  if (!editable) return;

  const discardBtn = container.querySelector('#seat-discard-draft-btn');
  if (discardBtn) {
    discardBtn.addEventListener('click', () => {
      seatingUiState.draftByRoom.delete(currentRoom);
      seatingUiState.swapSourceSeat = null;
      rerenderTab();
    });
  }

  ['#seat-rows', '#seat-cols', '#seat-room-label'].forEach(sel => {
    const el = container.querySelector(sel);
    if (el) {
      el.addEventListener('change', () => {
        seatingUiState.draftByRoom.set(currentRoom, getWorkingDraft());
        rerenderTab();
      });
    }
  });

  container.querySelectorAll('.seat-cell').forEach(cell => {
    cell.addEventListener('click', () => {
      const seatNo = cell.getAttribute('data-seat');
      const draft = getWorkingDraft();

      if (!seatingUiState.swapSourceSeat) {
        seatingUiState.swapSourceSeat = seatNo;
        rerenderTab();
        return;
      }

      if (seatingUiState.swapSourceSeat === seatNo) {
        seatingUiState.swapSourceSeat = null;
        rerenderTab();
        return;
      }

      const first = seatingUiState.swapSourceSeat;
      const temp = draft.assignments[first];
      if (draft.assignments[seatNo]) draft.assignments[first] = draft.assignments[seatNo];
      else delete draft.assignments[first];

      if (temp) draft.assignments[seatNo] = temp;
      else delete draft.assignments[seatNo];

      seatingUiState.swapSourceSeat = null;
      seatingUiState.draftByRoom.set(currentRoom, draft);
      rerenderTab();
      showToast(`Meja #${first} dan #${seatNo} ditukar. Klik "Simpan Denah & Kursi" untuk menyimpan.`, 'info');
    });
  });

  const sortRoomStudentsNumerically = () =>
    [...roomStudents].sort((a, b) =>
      String(a.noPeserta || a.nama || '').localeCompare(String(b.noPeserta || b.nama || ''), 'id', { numeric: true })
    );

  const autoJenjangBtn = container.querySelector('#seat-auto-jenjang-btn');
  if (autoJenjangBtn) {
    autoJenjangBtn.addEventListener('click', () => {
      const draft = getWorkingDraft();
      const neededRows = Math.max(draft.rows, Math.ceil(roomStudents.length / draft.cols));
      const res = distributeStudentsAntiAdjacent(roomStudents, {
        roomNames: [currentRoom],
        cols: draft.cols,
        rows: neededRows,
        groupBy: 'jenjang',
        randomize: true
      });
      const cfg = res.seatingConfigs[0] || { assignments: {} };
      draft.rows = cfg.rows || neededRows;
      draft.layoutType = 'anti-adjacent-jenjang';
      draft.assignments = { ...(cfg.assignments || {}) };
      seatingUiState.draftByRoom.set(currentRoom, draft);
      seatingUiState.swapSourceSeat = null;
      rerenderTab();
      showToast(
        res.adjacentOrthoConflicts === 0
          ? `Tempat duduk di ${currentRoom} (${draft.cols} kolom) berhasil ditata: kelas X, XI, dan XII tidak berdekatan. Tekan "Simpan Denah & Kursi" untuk menyimpan.`
          : `Penataan selesai dengan ${res.adjacentOrthoConflicts} pasangan sejenjang berdekatan karena komposisi peserta di ruang ini.`,
        res.adjacentOrthoConflicts === 0 ? 'success' : 'warning'
      );
    });
  }

  const autoSeqBtn = container.querySelector('#seat-auto-seq-btn');
  if (autoSeqBtn) {
    autoSeqBtn.addEventListener('click', () => {
      const draft = getWorkingDraft();
      const sorted = sortRoomStudentsNumerically();
      draft.assignments = {};
      sorted.forEach((s, idx) => { draft.assignments[String(idx + 1)] = s.id; });
      draft.rows = Math.max(draft.rows, Math.ceil(sorted.length / draft.cols));
      seatingUiState.draftByRoom.set(currentRoom, draft);
      rerenderTab();
      showToast('Kursi disusun urut nomor peserta. Klik "Simpan Denah & Kursi" untuk menyimpan.', 'info');
    });
  }

  const autoZigzagBtn = container.querySelector('#seat-auto-zigzag-btn');
  if (autoZigzagBtn) {
    autoZigzagBtn.addEventListener('click', () => {
      const draft = getWorkingDraft();
      const sorted = sortRoomStudentsNumerically();
      draft.rows = Math.max(draft.rows, Math.ceil(sorted.length / draft.cols));
      const cols = draft.cols;
      const rows = draft.rows;
      draft.assignments = {};

      const zigzagOrder = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const colIdx = r % 2 === 0 ? c : (cols - 1 - c);
          zigzagOrder.push(r * cols + colIdx + 1);
        }
      }
      sorted.forEach((s, idx) => {
        if (zigzagOrder[idx]) draft.assignments[String(zigzagOrder[idx])] = s.id;
      });
      seatingUiState.draftByRoom.set(currentRoom, draft);
      rerenderTab();
      showToast('Kursi disusun pola zig-zag. Klik "Simpan Denah & Kursi" untuk menyimpan.', 'info');
    });
  }

  const saveBtn = container.querySelector('#seat-save-btn');
  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      const draft = getWorkingDraft();
      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        await examService.saveSeating(draft);
        seatingUiState.draftByRoom.delete(currentRoom);
        showToast(`Denah & nomor kursi peserta di ${draft.namaRuang} berhasil disimpan dan disinkronkan ke Kartu & Daftar Hadir.`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Denah & Kursi';
      }
    });
  }
}
