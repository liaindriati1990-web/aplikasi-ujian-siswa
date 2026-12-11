/**
 * RoomDistributionTab.js
 * Tab 2 pada menu Kartu & Nomor:
 * Terdiri dari 2 sub-mode:
 * 1. Generate Ruang (tabel read-only Nama Siswa, Kelas, Nomor Ujian + generate & simpan Ruang, Nomor Kursi, Sesi)
 * 2. Generate Denah Duduk (Denah Tempat Duduk interaktif dipindahkan dari Atur Ujian)
 */

import { appStore } from '../../store/appStore.js';
import { assignExamRooms, evaluateSeatingAdjacency, studentService } from '../../services/studentService.js';
import { renderSeatingTab, bindSeatingTabEvents } from '../exam/SeatingTab.js';
import { showToast } from '../../components/Toast.js';
import { confirmDialog } from '../../components/Modal.js';
import { escapeHtml } from '../../utils/dom.js';
import { canEditData } from '../../utils/validators.js';

const roomDraftState = {
  roomSpread: 'anti-adjacent-jenjang',
  roomPrefix: 'Ruang ',
  startRoomNumber: 1,
  roomCount: 0,
  capacityPerRoom: 20,
  cols: 4,
  sesi: '1',
  filterRoom: 'ALL',
  hasDraft: false,
  wasReset: false,
  assignmentMap: new Map(),
  seatingConfigs: []
};

function getDisplayStudentsForRooms(state) {
  const activeStudents = (state.students || [])
    .filter(s => (s.status || 'Aktif') !== 'Nonaktif')
    .slice()
    .sort((a, b) => {
      const noA = String(a.noPeserta || '');
      const noB = String(b.noPeserta || '');
      if (noA && noB && noA !== noB) {
        return noA.localeCompare(noB, 'id', { numeric: true, sensitivity: 'base' });
      }
      const clsCmp = String(a.kelas || '').localeCompare(String(b.kelas || ''), 'id', { numeric: true, sensitivity: 'base' });
      if (clsCmp !== 0) return clsCmp;
      return String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' });
    });

  return activeStudents.map(st => {
    if (roomDraftState.wasReset) {
      return {
        student: st,
        ruang: '',
        noKursi: '',
        sesi: st.sesi || roomDraftState.sesi || '1'
      };
    }
    if (roomDraftState.hasDraft) {
      const draft = roomDraftState.assignmentMap.get(st.id);
      return {
        student: st,
        ruang: draft?.ruang || '',
        noKursi: draft?.noKursi || '',
        sesi: draft?.sesi || st.sesi || roomDraftState.sesi || '1'
      };
    }
    return {
      student: st,
      ruang: st.ruang || '',
      noKursi: st.noKursi || '',
      sesi: st.sesi || '1'
    };
  });
}

function renderGenerateRuangView(state) {
  const editable = canEditData(state.user);
  const allRows = getDisplayStudentsForRooms(state);
  const activeCount = allRows.length;
  const assignedCount = allRows.filter(r => Boolean(r.ruang)).length;
  const unnumberedCount = allRows.filter(r => !r.student.noPeserta).length;

  const suggestedRooms = Math.max(1, Math.ceil(activeCount / Math.max(1, roomDraftState.capacityPerRoom || 20)));
  if (!roomDraftState.roomCount || roomDraftState.roomCount < 1) {
    roomDraftState.roomCount = Math.max(
      suggestedRooms,
      Math.min(30, new Set(allRows.map(r => r.ruang).filter(Boolean)).size || suggestedRooms)
    );
  }

  const availableRooms = [...new Set(allRows.map(r => r.ruang).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
  const filteredRows = roomDraftState.filterRoom === 'ALL'
    ? allRows
    : allRows.filter(r => r.ruang === roomDraftState.filterRoom);
  const currentSeatingCfg = roomDraftState.hasDraft && roomDraftState.seatingConfigs.length > 0
    ? roomDraftState.seatingConfigs
    : (state.exam?.seating || []);
  const activeGroupMode = (
    roomDraftState.hasDraft
      ? roomDraftState.roomSpread
      : (currentSeatingCfg[0]?.layoutType || roomDraftState.roomSpread)
  ) === 'anti-adjacent-jenjang' ? 'jenjang' : 'rombel';
  const adjStats = assignedCount > 0 ? evaluateSeatingAdjacency(allRows, currentSeatingCfg, activeGroupMode) : { ortho: 0, diag: 0 };

  return `
    <div class="panel">
      <div class="panel-header">
        <div>
          <div class="panel-title">Pembagian Ruang, Nomor Kursi, dan Sesi</div>
          <div class="panel-subtitle">
            Total peserta aktif: <strong>${activeCount} siswa</strong> &bull; Telah memperoleh ruang: <strong>${assignedCount}/${activeCount}</strong>
            ${unnumberedCount > 0 ? ` &bull; <span class="badge badge-warning">${unnumberedCount} belum memiliki nomor ujian</span>` : ''}
            ${assignedCount > 0
              ? (adjStats.ortho === 0
                ? ` &bull; <span class="badge badge-success">Bebas Berdekatan (${activeGroupMode === 'jenjang' ? 'Kelas X, XI, XII Terpisah' : 'Antar-Rombel Terpisah'})</span>`
                : ` &bull; <span class="badge badge-warning">Terdapat ${adjStats.ortho} pasangan ${activeGroupMode === 'jenjang' ? 'jenjang kelas yang sama' : 'sekelas'} bersebelahan</span>`)
              : ''}
          </div>
        </div>
        <div class="toolbar-group">
          ${roomDraftState.hasDraft ? `<span class="badge badge-warning">Pratinjau Hasil — Tekan Simpan</span>` : ''}
          ${roomDraftState.wasReset ? `<span class="badge badge-danger">Pengaturan Telah Diatur Ulang</span>` : ''}
        </div>
      </div>

      <div class="panel-body">
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(185px, 1fr));gap:12px;margin-bottom:14px;">
          <div class="form-group">
            <label class="form-label" for="room-spread-mode">Metode Pembagian Ruang &amp; Kursi</label>
            <select id="room-spread-mode" class="form-control" ${!editable ? 'disabled' : ''}>
              <option value="anti-adjacent-jenjang" ${roomDraftState.roomSpread === 'anti-adjacent-jenjang' ? 'selected' : ''}>Acak Anti-Berdekatan Tingkat Kelas (Pisah X, XI, XII)</option>
              <option value="anti-adjacent" ${roomDraftState.roomSpread === 'anti-adjacent' ? 'selected' : ''}>Acak Kelas Berdasarkan Rombel (Anti-Berdekatan)</option>
              <option value="sequential" ${roomDraftState.roomSpread === 'sequential' ? 'selected' : ''}>Urut Berdasarkan Nomor Ujian</option>
            </select>
          </div>

          <div class="form-group">
            <label class="form-label" for="room-prefix">Awalan Nama Ruang</label>
            <input type="text" id="room-prefix" class="form-control" value="${escapeHtml(roomDraftState.roomPrefix)}" ${!editable ? 'disabled' : ''} />
          </div>

          <div class="form-group">
            <label class="form-label" for="room-start-num">Nomor Ruang Awal</label>
            <input type="number" id="room-start-num" class="form-control" min="1" max="99" value="${escapeHtml(String(roomDraftState.startRoomNumber))}" ${!editable ? 'disabled' : ''} />
          </div>

          <div class="form-group">
            <label class="form-label" for="room-count">Jumlah Ruang</label>
            <input type="number" id="room-count" class="form-control" min="1" max="30" value="${escapeHtml(String(roomDraftState.roomCount))}" ${!editable ? 'disabled' : ''} />
          </div>

          <div class="form-group">
            <label class="form-label" for="room-capacity">Kapasitas / Ruang</label>
            <input type="number" id="room-capacity" class="form-control" min="4" max="60" value="${escapeHtml(String(roomDraftState.capacityPerRoom))}" ${!editable ? 'disabled' : ''} />
          </div>

          <div class="form-group">
            <label class="form-label" for="room-cols">Jumlah Kolom Meja</label>
            <input type="number" id="room-cols" class="form-control" min="2" max="10" value="${escapeHtml(String(roomDraftState.cols))}" ${!editable ? 'disabled' : ''} />
          </div>

          <div class="form-group">
            <label class="form-label" for="room-sesi">Sesi</label>
            <input type="text" id="room-sesi" class="form-control" value="${escapeHtml(roomDraftState.sesi)}" ${!editable ? 'disabled' : ''} />
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border-color);margin-bottom:16px;">
          <div class="toolbar-group">
            ${editable ? `
              <button type="button" class="btn btn-primary" id="room-generate-btn">Generate</button>
              <button type="button" class="btn btn-success" id="room-save-btn">Simpan</button>
              <button type="button" class="btn btn-danger" id="room-reset-btn">Reset</button>
            ` : ''}
          </div>

          <div style="display:flex;align-items:center;gap:8px;">
            <label for="room-filter-select" style="font-size:12.5px;color:var(--text-muted);white-space:nowrap;">Filter Ruang:</label>
            <select id="room-filter-select" class="form-control" style="min-width:170px;">
              <option value="ALL">Semua Ruang (${allRows.length})</option>
              ${availableRooms.map(r => `
                <option value="${escapeHtml(r)}" ${roomDraftState.filterRoom === r ? 'selected' : ''}>${escapeHtml(r)}</option>
              `).join('')}
            </select>
          </div>
        </div>

        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th style="width:52px;">No</th>
                <th>Nama Siswa</th>
                <th>Kelas</th>
                <th>Nomor Ujian</th>
                <th>Ruang</th>
                <th>Nomor Kursi</th>
                <th>Sesi</th>
              </tr>
            </thead>
            <tbody>
              ${filteredRows.length === 0 ? `
                <tr>
                  <td colspan="7" style="text-align:center;padding:34px;color:var(--text-muted);">
                    Belum ada siswa aktif untuk ditampilkan.
                  </td>
                </tr>
              ` : filteredRows.map((row, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td><div style="font-weight:700;">${escapeHtml(row.student.nama || '-')}</div></td>
                  <td><span style="font-weight:600;">${escapeHtml(row.student.kelas || '-')}</span></td>
                  <td>
                    ${row.student.noPeserta
                      ? `<code style="font-weight:700;color:var(--theme-primary);">${escapeHtml(row.student.noPeserta)}</code>`
                      : `<span style="color:var(--text-muted);font-style:italic;">Belum diisi</span>`}
                  </td>
                  <td>
                    ${row.ruang
                      ? `<span class="badge badge-theme">${escapeHtml(row.ruang)}</span>`
                      : `<span style="color:var(--text-muted);font-style:italic;">Belum diatur</span>`}
                  </td>
                  <td>${row.noKursi ? `<strong>#${escapeHtml(row.noKursi)}</strong>` : '-'}</td>
                  <td>${escapeHtml(row.sesi || '1')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

export function renderRoomDistributionTab(state) {
  const activeSubTab = state.roomSubTab === 'generate-denah' ? 'generate-denah' : 'generate-ruang';

  return `
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
      <button type="button"
        class="btn ${activeSubTab === 'generate-ruang' ? 'btn-primary' : 'btn-secondary'} room-subtab-btn"
        data-subtab="generate-ruang">
        Generate Ruang
      </button>
      <button type="button"
        class="btn ${activeSubTab === 'generate-denah' ? 'btn-primary' : 'btn-secondary'} room-subtab-btn"
        data-subtab="generate-denah">
        Generate Denah Duduk
      </button>
    </div>

    ${activeSubTab === 'generate-denah' ? renderSeatingTab(state) : renderGenerateRuangView(state)}
  `;
}

export function bindRoomDistributionTabEvents(container, state, rerenderTab) {
  container.querySelectorAll('.room-subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      appStore.setState({ roomSubTab: btn.dataset.subtab });
    });
  });

  const activeSubTab = state.roomSubTab === 'generate-denah' ? 'generate-denah' : 'generate-ruang';
  if (activeSubTab === 'generate-denah') {
    bindSeatingTabEvents(container, state, rerenderTab);
    return;
  }

  const normalizeSpreadMode = (val) => {
    if (val === 'sequential' || val === 'anti-adjacent' || val === 'anti-adjacent-jenjang') return val;
    return 'anti-adjacent-jenjang';
  };

  container.querySelector('#room-spread-mode')?.addEventListener('change', e => {
    roomDraftState.roomSpread = normalizeSpreadMode(e.target.value);
  });
  container.querySelector('#room-prefix')?.addEventListener('change', e => {
    roomDraftState.roomPrefix = e.target.value;
  });
  container.querySelector('#room-start-num')?.addEventListener('change', e => {
    roomDraftState.startRoomNumber = Math.max(1, Number(e.target.value || 1));
  });
  container.querySelector('#room-count')?.addEventListener('change', e => {
    roomDraftState.roomCount = Math.max(1, Math.min(30, Number(e.target.value || 1)));
  });
  container.querySelector('#room-capacity')?.addEventListener('change', e => {
    roomDraftState.capacityPerRoom = Math.max(4, Math.min(60, Number(e.target.value || 20)));
  });
  container.querySelector('#room-cols')?.addEventListener('change', e => {
    roomDraftState.cols = Math.max(2, Math.min(10, Number(e.target.value || 4)));
  });
  container.querySelector('#room-sesi')?.addEventListener('change', e => {
    roomDraftState.sesi = String(e.target.value || '1').trim() || '1';
  });
  container.querySelector('#room-filter-select')?.addEventListener('change', e => {
    roomDraftState.filterRoom = e.target.value || 'ALL';
    rerenderTab();
  });

  container.querySelector('#room-generate-btn')?.addEventListener('click', () => {
    const spread = normalizeSpreadMode(container.querySelector('#room-spread-mode')?.value);
    const prefix = String(container.querySelector('#room-prefix')?.value ?? roomDraftState.roomPrefix);
    const startNum = Math.max(1, Number(container.querySelector('#room-start-num')?.value || 1));
    const roomCount = Math.max(1, Math.min(30, Number(container.querySelector('#room-count')?.value || 6)));
    const capacityPerRoom = Math.max(4, Math.min(60, Number(container.querySelector('#room-capacity')?.value || 20)));
    const cols = Math.max(2, Math.min(10, Number(container.querySelector('#room-cols')?.value || 4)));
    const sesi = String(container.querySelector('#room-sesi')?.value || '1').trim() || '1';

    roomDraftState.roomSpread = spread;
    roomDraftState.roomPrefix = prefix;
    roomDraftState.startRoomNumber = startNum;
    roomDraftState.roomCount = roomCount;
    roomDraftState.capacityPerRoom = capacityPerRoom;
    roomDraftState.cols = cols;
    roomDraftState.sesi = sesi;

    const students = appStore.getState().students || [];
    const result = assignExamRooms(students, {
      roomSpread: spread,
      roomPrefix: prefix,
      startRoomNumber: startNum,
      roomCount,
      cols,
      capacityPerRoom,
      sesi
    });

    if (result.assignments.length === 0) {
      showToast('Tidak ada siswa aktif untuk dibagi ruang.', 'warning');
      return;
    }

    roomDraftState.hasDraft = true;
    roomDraftState.wasReset = false;
    roomDraftState.filterRoom = 'ALL';
    roomDraftState.assignmentMap = new Map(result.assignments.map(a => [a.id, a]));
    roomDraftState.seatingConfigs = result.seatingConfigs;

    const isAntiAdj = spread === 'anti-adjacent' || spread === 'anti-adjacent-jenjang';
    const adjLabel = spread === 'anti-adjacent-jenjang' ? 'jenjang kelas sama bersebelahan' : 'sekelas bersebelahan';
    const conflictMsg = isAntiAdj
      ? ` (${adjLabel}: ${result.adjacentOrthoConflicts}, diagonal: ${result.adjacentDiagConflicts})`
      : '';
    if (isAntiAdj && result.impossibleRooms?.length > 0) {
      const firstWarn = result.impossibleRooms[0];
      showToast(`Peserta telah dibagi ke ${result.seatingConfigs.length} ruang, tetapi kelompok ${firstWarn.rombelKey} melebihi 50% kapasitas ${firstWarn.roomName} (${firstWarn.count}/${firstWarn.total}). Pertimbangkan menambah ruang.`, 'warning', 5200);
    } else {
      showToast(`Pembagian ruang berhasil disusun untuk ${result.assignments.length} peserta pada ${result.seatingConfigs.length} ruang${conflictMsg}. Tekan Simpan untuk menyimpan ke basis data.`, 'success');
    }
    rerenderTab();
  });

  container.querySelector('#room-save-btn')?.addEventListener('click', async () => {
    const btn = container.querySelector('#room-save-btn');
    const latestState = appStore.getState();
    const allRows = getDisplayStudentsForRooms(latestState);
    const hasAssigned = allRows.some(r => Boolean(r.ruang));

    if (!hasAssigned) {
      showToast('Pembagian ruang masih kosong. Silakan klik Generate terlebih dahulu sebelum menyimpan.', 'warning');
      return;
    }

    const assignments = allRows.map(r => ({
      id: r.student.id,
      ruang: r.ruang,
      noKursi: r.noKursi,
      sesi: r.sesi || '1'
    }));

    const seatingConfigs = roomDraftState.hasDraft && roomDraftState.seatingConfigs.length > 0
      ? roomDraftState.seatingConfigs
      : [...new Set(assignments.map(a => a.ruang).filter(Boolean))].map(ruang => {
          const prev = (latestState.exam?.seating || []).find(s => s.ruang === ruang) || {};
          const maxSeat = assignments.filter(a => a.ruang === ruang).length;
          const cols = Math.max(2, Number(prev.cols || roomDraftState.cols || 4));
          return {
            ruang,
            namaRuang: prev.namaRuang || ruang,
            rows: Math.max(Number(prev.rows || 5), Math.ceil(maxSeat / cols) || 5),
            cols,
            layoutType: prev.layoutType || 'regular',
            deskGap: prev.deskGap || 'single'
          };
        });

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
    }

    try {
      await studentService.saveExamRooms({
        periodKey: latestState.settings?.activeExamPeriodKey || '',
        assignments,
        seatingConfigs,
        replaceSeating: true
      });

      roomDraftState.hasDraft = false;
      roomDraftState.wasReset = false;
      roomDraftState.assignmentMap = new Map();
      roomDraftState.seatingConfigs = [];

      showToast('Pembagian ruang, nomor kursi, sesi, dan denah berhasil disimpan ke basis data.', 'success');
      rerenderTab();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan pembagian ruang.', 'error');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Simpan';
      }
    }
  });

  container.querySelector('#room-reset-btn')?.addEventListener('click', () => {
    confirmDialog({
      title: 'Atur Ulang Pembagian Ruang',
      message: 'Apakah Anda yakin ingin mengatur ulang pembagian ruang dan nomor kursi peserta?',
      confirmText: 'Ya',
      danger: true
    }).then(confirmed => {
      if (!confirmed) return;
      roomDraftState.hasDraft = false;
      roomDraftState.wasReset = true;
      roomDraftState.filterRoom = 'ALL';
      roomDraftState.assignmentMap = new Map();
      roomDraftState.seatingConfigs = [];
      showToast('Pembagian ruang pada tampilan telah diatur ulang. Silakan pilih metode lalu tekan Generate.', 'info');
      rerenderTab();
    });
  });
}
