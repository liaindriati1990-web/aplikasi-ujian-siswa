/**
 * PrintOutputTab.js — Langkah 2 Cetak Kartu: Pratinjau & Cetak Kartu
 * - Hanya mengambil siswa Aktif/Susulan dari SSOT Students
 * - Mendukung cetak Kolektif per Ruang / per Rombel Kelas maupun Perorangan
 * - Paginasi A4 presisi (8 kartu per lembar untuk 1 sisi, 4 pasang per lembar untuk mode lipat)
 */

import { escapeHtml } from '../../utils/dom.js';
import { getAvailableRooms } from '../../config/rooms.config.js';
import { normalizeStudentName } from '../../utils/validators.js';
import { renderCardFront, renderCardBack } from '../../components/ExamCardRenderer.js';
import { triggerPrintHtml } from '../../utils/printHelper.js';
import { showToast } from '../../components/Toast.js';

let printOutputState = {
  printMode: 'kolektif-ruang', // 'perorangan' | 'kolektif-ruang' | 'kolektif-kelas'
  printSide: 'duplex', // 'duplex' | 'front' | 'back'
  selectedStudentId: '',
  selectedRuang: '',
  selectedKelas: '',
  searchStudent: ''
};

function chunkArray(items, chunkSize) {
  const chunks = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

export function renderCardsPrintPayload(targets, printSide, settings, assets, exam) {
  if (printSide === 'duplex') {
    const pages = chunkArray(targets, 4);
    return pages.map(pageItems => `
      <section class="print-sheet">
        <div class="print-cards-duplex-grid">
          ${pageItems.map(s => `
            <div class="print-duplex-pair">
              ${renderCardFront(s, settings, assets)}
              ${renderCardBack(s, settings, assets, exam)}
            </div>
          `).join('')}
        </div>
      </section>
    `).join('');
  }

  const isTenPerSheet = printSide === 'front-10' || printSide === 'back-10';
  const perPage = isTenPerSheet ? 10 : 8;
  const sideOnly = (printSide === 'back' || printSide === 'back-10') ? 'back' : 'front';
  const pages = chunkArray(targets, perPage);
  return pages.map(pageItems => `
    <section class="print-sheet${isTenPerSheet ? ' print-sheet-cards-10' : ''}">
      <div class="print-cards-grid${isTenPerSheet ? ' print-cards-grid-10' : ''}">
        ${pageItems.map(s => (
          sideOnly === 'front'
            ? renderCardFront(s, settings, assets)
            : renderCardBack(s, settings, assets, exam)
        )).join('')}
      </div>
    </section>
  `).join('');
}

export function renderPrintOutputTab(state) {
  const { settings, assets, exam } = state;
  const activeStudents = (state.students || []).filter(s => (s.status || 'Aktif') !== 'Nonaktif');
  const rooms = getAvailableRooms(activeStudents, exam?.seating || []);
  const classes = [...new Set(activeStudents.map(s => s.kelas).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
  );

  if (!printOutputState.selectedRuang || (rooms.length > 0 && !rooms.includes(printOutputState.selectedRuang) && printOutputState.selectedRuang !== 'ALL')) {
    const firstPopulatedRoom = rooms.find(r => activeStudents.some(s => s.ruang === r));
    printOutputState.selectedRuang = firstPopulatedRoom || rooms[0] || 'ALL';
  }
  if (!printOutputState.selectedKelas || (classes.length > 0 && !classes.includes(printOutputState.selectedKelas) && printOutputState.selectedKelas !== 'ALL')) {
    printOutputState.selectedKelas = classes[0] || 'ALL';
  }

  const q = printOutputState.searchStudent.trim().toLowerCase();
  const matchingStudents = q
    ? activeStudents.filter(s => `${s.nama} ${s.nisn} ${s.noPeserta} ${s.kelas}`.toLowerCase().includes(q))
    : activeStudents;

  if (!printOutputState.selectedStudentId || !activeStudents.some(s => s.id === printOutputState.selectedStudentId)) {
    printOutputState.selectedStudentId = matchingStudents[0]?.id || activeStudents[0]?.id || '';
  }

  const sortCards = (list) => [...list].sort((a, b) => {
    if (a.noPeserta && b.noPeserta) {
      return String(a.noPeserta).localeCompare(String(b.noPeserta), 'id', { numeric: true });
    }
    return String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
  });

  let targets = [];
  if (printOutputState.printMode === 'perorangan') {
    const found = activeStudents.find(s => s.id === printOutputState.selectedStudentId);
    targets = found ? [found] : [];
  } else if (printOutputState.printMode === 'kolektif-kelas') {
    targets = sortCards(
      printOutputState.selectedKelas === 'ALL'
        ? activeStudents
        : activeStudents.filter(s => s.kelas === printOutputState.selectedKelas)
    );
  } else {
    targets = sortCards(
      printOutputState.selectedRuang === 'ALL'
        ? activeStudents
        : activeStudents.filter(s => s.ruang === printOutputState.selectedRuang)
    );
  }

  const previewTarget = targets[0] || activeStudents[0] || {
    id: 'sample',
    noPeserta: 'SAS-2026-1-001',
    nisn: '0081234501',
    nama: 'CONTOH PESERTA UJIAN',
    tempatLahir: 'Jakarta',
    tanggalLahir: '2009-05-14',
    kelas: 'XII-M1',
    ruang: 'Ruang 1',
    noKursi: '1'
  };

  const perSheet = printOutputState.printSide === 'duplex'
    ? 4
    : ((printOutputState.printSide === 'front-10' || printOutputState.printSide === 'back-10') ? 10 : 8);
  const totalSheets = Math.ceil(targets.length / perSheet);

  return `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Opsi Cetak Kartu Peserta (8,5 cm × 5,5 cm)</div>
            <div class="panel-subtitle">Pilih kelompok peserta serta tata letak kertas A4 sebelum proses pencetakan.</div>
          </div>
          <div class="toolbar-group">
            <select id="po-side-select" class="form-control" style="width:auto;">
              <option value="duplex" ${printOutputState.printSide === 'duplex' ? 'selected' : ''}>Depan dan Belakang Berdampingan (4 Kartu per Lembar A4)</option>
              <option value="front" ${printOutputState.printSide === 'front' ? 'selected' : ''}>Sisi Depan (8 Kartu per Lembar A4)</option>
              <option value="front-10" ${printOutputState.printSide === 'front-10' ? 'selected' : ''}>Sisi Depan Padat (10 Kartu per Lembar A4)</option>
              <option value="back" ${printOutputState.printSide === 'back' ? 'selected' : ''}>Sisi Belakang (8 Kartu per Lembar A4)</option>
              <option value="back-10" ${printOutputState.printSide === 'back-10' ? 'selected' : ''}>Sisi Belakang Padat (10 Kartu per Lembar A4)</option>
            </select>
            <button type="button" class="btn btn-primary" id="po-print-btn" ${targets.length === 0 ? 'disabled' : ''}>
              ${printOutputState.printMode === 'perorangan'
                ? 'Cetak Kartu Peserta Ini'
                : `Cetak ${targets.length} Kartu (${totalSheets} Lembar A4)`}
            </button>
          </div>
        </div>

        <div class="panel-body">
          <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;">
            <button type="button" class="btn ${printOutputState.printMode === 'kolektif-ruang' ? 'btn-primary' : 'btn-secondary'}" data-print-mode="kolektif-ruang">
              Kolektif per Ruang Ujian
            </button>
            <button type="button" class="btn ${printOutputState.printMode === 'kolektif-kelas' ? 'btn-primary' : 'btn-secondary'}" data-print-mode="kolektif-kelas">
              Kolektif per Rombel Kelas
            </button>
            <button type="button" class="btn ${printOutputState.printMode === 'perorangan' ? 'btn-primary' : 'btn-secondary'}" data-print-mode="perorangan">
              Perorangan (1 Siswa)
            </button>
          </div>

          ${printOutputState.printMode === 'perorangan' ? `
            <div class="form-grid" style="align-items:end;">
              <div class="form-group">
                <label class="form-label">Cari Siswa (Nama / NISN / No. Peserta)</label>
                <input type="search" id="po-student-search" class="form-control" value="${escapeHtml(printOutputState.searchStudent)}" placeholder="Ketik nama atau nomor peserta..." />
              </div>
              <div class="form-group">
                <label class="form-label">Pilih Peserta (${matchingStudents.length} ditemukan)</label>
                <select id="po-student-select" class="form-control">
                  ${matchingStudents.length === 0
                    ? `<option value="">-- Tidak ada peserta cocok --</option>`
                    : matchingStudents.map(s => `
                      <option value="${escapeHtml(s.id)}" ${s.id === printOutputState.selectedStudentId ? 'selected' : ''}>
                        ${escapeHtml(normalizeStudentName(s.nama))} — ${escapeHtml(s.noPeserta || 'Belum ada No. Ujian')} (${escapeHtml(s.ruang || '-')})
                      </option>
                    `).join('')}
                </select>
              </div>
            </div>
          ` : printOutputState.printMode === 'kolektif-kelas' ? `
            <div class="form-grid" style="align-items:end;">
              <div class="form-group">
                <label class="form-label">Pilih Rombel Kelas</label>
                <select id="po-kelas-select" class="form-control">
                  ${classes.map(k => {
                    const cnt = activeStudents.filter(s => s.kelas === k).length;
                    return `<option value="${escapeHtml(k)}" ${printOutputState.selectedKelas === k ? 'selected' : ''}>${escapeHtml(k)} (${cnt} siswa)</option>`;
                  }).join('')}
                  <option value="ALL" ${printOutputState.selectedKelas === 'ALL' ? 'selected' : ''}>Semua Rombel (${activeStudents.length} siswa)</option>
                </select>
              </div>
              <div class="form-group">
                <div style="padding:10px 12px;border-radius:8px;background:var(--theme-soft-bg);color:var(--theme-soft-text);font-size:12.5px;font-weight:600;">
                  Siap mencetak <strong>${targets.length} kartu</strong> (${totalSheets} lembar A4). Ketentuan cetak: gunakan kertas A4, skala 100%, dan aktifkan latar grafis.
                </div>
              </div>
            </div>
          ` : `
            <div class="form-grid" style="align-items:end;">
              <div class="form-group">
                <label class="form-label">Pilih Ruang Ujian</label>
                <select id="po-room-select" class="form-control">
                  ${rooms.map(r => {
                    const cnt = activeStudents.filter(s => s.ruang === r).length;
                    return `<option value="${escapeHtml(r)}" ${printOutputState.selectedRuang === r ? 'selected' : ''}>${escapeHtml(r)} (${cnt} peserta)</option>`;
                  }).join('')}
                  <option value="ALL" ${printOutputState.selectedRuang === 'ALL' ? 'selected' : ''}>Semua Ruang (${activeStudents.length} peserta)</option>
                </select>
              </div>
              <div class="form-group">
                <div style="padding:10px 12px;border-radius:8px;background:var(--theme-soft-bg);color:var(--theme-soft-text);font-size:12.5px;font-weight:600;">
                  Siap mencetak <strong>${targets.length} kartu</strong> (${totalSheets} lembar A4). Ketentuan cetak: gunakan kertas A4, skala 100%, dan aktifkan latar grafis.
                </div>
              </div>
            </div>
          `}
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Pratinjau Kartu Fisik (8,5 cm × 5,5 cm)</div>
            <div class="panel-subtitle">Contoh tampilan: <strong>${escapeHtml(normalizeStudentName(previewTarget.nama))}</strong> (${escapeHtml(previewTarget.noPeserta || 'Belum ada nomor')})</div>
          </div>
          <span class="badge badge-theme">Ukuran Presisi 1:1</span>
        </div>
        <div class="panel-body">
          <div class="card-preview-stage">
            <div class="card-preview-box">
              <span class="card-preview-caption">Sisi Depan (8,5 cm × 5,5 cm)</span>
              ${renderCardFront(previewTarget, settings, assets)}
            </div>
            <div class="card-preview-box">
              <span class="card-preview-caption">Sisi Belakang (8,5 cm × 5,5 cm)</span>
              ${renderCardBack(previewTarget, settings, assets, exam)}
            </div>
          </div>
        </div>
      </div>

      ${printOutputState.printMode !== 'perorangan' ? `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Daftar Peserta yang Akan Dicetak (${targets.length})</div>
          </div>
          <div class="panel-body" style="padding:0;">
            <div class="table-wrap" style="border:none;border-radius:0;">
              <table class="table">
                <thead>
                  <tr>
                    <th style="width:45px;">No</th>
                    <th>Nomor Peserta</th>
                    <th>Nama Peserta</th>
                    <th>NISN</th>
                    <th>Kelas</th>
                    <th>Ruang &amp; Kursi</th>
                  </tr>
                </thead>
                <tbody>
                  ${targets.length === 0 ? `
                    <tr><td colspan="6" style="text-align:center;padding:22px;color:var(--text-muted);">Belum ada peserta pada pilihan ini. Atur penomoran dan pembagian ruang pada tab <strong>1. Penomoran Ujian</strong> dan <strong>2. Pembagian Ruang</strong>.</td></tr>
                  ` : targets.map((s, idx) => `
                    <tr>
                      <td>${idx + 1}</td>
                      <td><span class="badge badge-theme">${escapeHtml(s.noPeserta || '-')}</span></td>
                      <td><strong>${escapeHtml(normalizeStudentName(s.nama))}</strong></td>
                      <td><code>${escapeHtml(s.nisn || '-')}</code></td>
                      <td>${escapeHtml(s.kelas || '-')}</td>
                      <td>${escapeHtml(s.ruang || '-')} (Kursi ${escapeHtml(s.noKursi || '-')})</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

export function bindPrintOutputTabEvents(container, state, rerenderTab) {
  const { settings, assets, exam } = state;
  const activeStudents = (state.students || []).filter(s => (s.status || 'Aktif') !== 'Nonaktif');

  container.querySelectorAll('[data-print-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      printOutputState.printMode = btn.getAttribute('data-print-mode');
      rerenderTab();
    });
  });

  container.querySelector('#po-side-select').addEventListener('change', (e) => {
    printOutputState.printSide = e.target.value;
    rerenderTab();
  });

  const searchInput = container.querySelector('#po-student-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const pos = e.target.selectionStart;
      printOutputState.searchStudent = e.target.value;
      rerenderTab();
      const next = (container.closest('.page-content') || container).querySelector('#po-student-search');
      if (next) {
        next.focus();
        if (typeof pos === 'number') next.setSelectionRange(pos, pos);
      }
    });
  }

  const studentSelect = container.querySelector('#po-student-select');
  if (studentSelect) {
    studentSelect.addEventListener('change', (e) => {
      printOutputState.selectedStudentId = e.target.value;
      rerenderTab();
    });
  }

  const roomSelect = container.querySelector('#po-room-select');
  if (roomSelect) {
    roomSelect.addEventListener('change', (e) => {
      printOutputState.selectedRuang = e.target.value;
      rerenderTab();
    });
  }

  const kelasSelect = container.querySelector('#po-kelas-select');
  if (kelasSelect) {
    kelasSelect.addEventListener('change', (e) => {
      printOutputState.selectedKelas = e.target.value;
      rerenderTab();
    });
  }

  container.querySelector('#po-print-btn').addEventListener('click', async () => {
    let targets = [];
    if (printOutputState.printMode === 'perorangan') {
      const found = activeStudents.find(s => s.id === printOutputState.selectedStudentId);
      if (found) targets = [found];
    } else if (printOutputState.printMode === 'kolektif-kelas') {
      targets = printOutputState.selectedKelas === 'ALL'
        ? activeStudents
        : activeStudents.filter(s => s.kelas === printOutputState.selectedKelas);
    } else {
      targets = printOutputState.selectedRuang === 'ALL'
        ? activeStudents
        : activeStudents.filter(s => s.ruang === printOutputState.selectedRuang);
    }

    targets = [...targets].sort((a, b) => {
      if (a.noPeserta && b.noPeserta) {
        return String(a.noPeserta).localeCompare(String(b.noPeserta), 'id', { numeric: true });
      }
      return String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
    });

    if (targets.length === 0) {
      showToast('Tidak ada kartu peserta yang siap dicetak.', 'warning');
      return;
    }

    const html = renderCardsPrintPayload(targets, printOutputState.printSide, settings, assets, exam);
    await triggerPrintHtml(html);
  });
}
