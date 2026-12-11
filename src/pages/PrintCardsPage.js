/**
 * PrintCardsPage.js
 * Menu Kartu & Nomor dengan 3 Tab Terarah:
 * 1. Penomoran Ujian (generate otomatis & arsip periode per jenis ujian, tahun, semester)
 * 2. Pembagian Ruang (Generate Ruang & Generate Denah Duduk)
 * 3. Pratinjau & Cetak Kartu (cetak A4 terpaginasi rapi per ruang/kelas atau perorangan)
 */

import { appStore } from '../store/appStore.js';
import { renderExamNumberingTab, bindExamNumberingTabEvents } from './print/ExamNumberingTab.js';
import { renderRoomDistributionTab, bindRoomDistributionTabEvents } from './print/RoomDistributionTab.js';
import { renderPrintOutputTab, bindPrintOutputTabEvents } from './print/PrintOutputTab.js';

const PRINT_TABS = [
  { id: 'penomoran', label: '1. Penomoran Ujian' },
  { id: 'pembagian-ruang', label: '2. Pembagian Ruang' },
  { id: 'cetak-kartu', label: '3. Pratinjau & Cetak Kartu' }
];

function resolveActivePrintTab(printTab) {
  if (printTab === 'pembagian-ruang' || printTab === 'cetak-kartu' || printTab === 'penomoran') {
    return printTab;
  }
  return 'penomoran';
}

export function renderPrintCardsPage(state) {
  const activeTab = resolveActivePrintTab(state.printTab);
  let tabContent = '';
  if (activeTab === 'cetak-kartu') {
    tabContent = renderPrintOutputTab(state);
  } else if (activeTab === 'pembagian-ruang') {
    tabContent = renderRoomDistributionTab(state);
  } else {
    tabContent = renderExamNumberingTab(state);
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Kartu &amp; Nomor Ujian</h1>
        <p class="page-desc">
          Susun nomor ujian per periode, atur pembagian ruang serta denah tempat duduk, lalu pratinjau dan cetak kartu peserta ujian.
        </p>
      </div>
    </div>

    <div class="tabs-bar" role="tablist">
      ${PRINT_TABS.map(tab => `
        <button type="button" role="tab" class="tab-btn ${activeTab === tab.id ? 'active' : ''}" data-print-tab="${tab.id}">
          ${tab.label}
        </button>
      `).join('')}
    </div>

    <div id="print-tab-panel">${tabContent}</div>
  `;
}

export function bindPrintCardsEvents(container, state) {
  container.querySelectorAll('[data-print-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      appStore.setState({ printTab: btn.getAttribute('data-print-tab') });
    });
  });

  const panel = container.querySelector('#print-tab-panel');
  const rerenderTab = () => {
    const host = container.closest('.page-content') || container;
    const latestState = appStore.getState();
    host.innerHTML = renderPrintCardsPage(latestState);
    bindPrintCardsEvents(host, latestState);
  };

  const activeTab = resolveActivePrintTab(state.printTab);
  if (activeTab === 'cetak-kartu') {
    bindPrintOutputTabEvents(panel, state, rerenderTab);
  } else if (activeTab === 'pembagian-ruang') {
    bindRoomDistributionTabEvents(panel, state, rerenderTab);
  } else {
    bindExamNumberingTabEvents(panel, state, rerenderTab);
  }
}
