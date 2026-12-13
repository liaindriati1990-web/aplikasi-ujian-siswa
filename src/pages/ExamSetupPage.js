/**
 * ExamSetupPage.js
 * Menu Atur Ujian dengan 6 Tab:
 * 1. Tata Tertib Ujian
 * 2. Jadwal Ujian
 * 3. Jadwal Pengawas
 * 4. Daftar Hadir Siswa
 * 5. Daftar Hadir Pengawas
 * 6. Berita Acara
 */

import { appStore } from '../store/appStore.js';
import { renderRulesTab, bindRulesTabEvents } from './exam/RulesTab.js';
import { renderSchedulesTab, bindSchedulesTabEvents } from './exam/SchedulesTab.js';
import { renderSupervisorsTab, bindSupervisorsTabEvents } from './exam/SupervisorsTab.js';
import { renderAttendanceTab, bindAttendanceTabEvents } from './exam/AttendanceTab.js';
import { renderSupervisorAttendanceTab, bindSupervisorAttendanceTabEvents } from './exam/SupervisorAttendanceTab.js';
import { renderMinutesTab, bindMinutesTabEvents } from './exam/MinutesTab.js';

const EXAM_TABS = [
  { id: 'tata-tertib', label: 'Tata Tertib Ujian' },
  { id: 'jadwal-ujian', label: 'Jadwal Ujian' },
  { id: 'jadwal-pengawas', label: 'Jadwal Pengawas' },
  { id: 'daftar-hadir', label: 'Daftar Hadir Siswa' },
  { id: 'daftar-hadir-pengawas', label: 'Daftar Hadir Pengawas' },
  { id: 'berita-acara', label: 'Berita Acara' }
];

export function renderExamSetupPage(state) {
  const activeTab = EXAM_TABS.some(t => t.id === state.examTab) ? state.examTab : 'tata-tertib';

  let tabContent = '';
  switch (activeTab) {
    case 'jadwal-ujian':
      tabContent = renderSchedulesTab(state);
      break;
    case 'jadwal-pengawas':
      tabContent = renderSupervisorsTab(state);
      break;
    case 'daftar-hadir':
      tabContent = renderAttendanceTab(state);
      break;
    case 'daftar-hadir-pengawas':
      tabContent = renderSupervisorAttendanceTab(state);
      break;
    case 'berita-acara':
      tabContent = renderMinutesTab(state);
      break;
    case 'tata-tertib':
    default:
      tabContent = renderRulesTab(state);
      break;
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Atur Ujian</h1>
        <p class="page-desc">Kelola tata tertib ujian, jadwal ujian, jadwal pengawas, daftar hadir siswa, daftar hadir pengawas, dan berita acara.</p>
      </div>
    </div>

    <div class="tabs-bar" role="tablist">
      ${EXAM_TABS.map(tab => `
        <button type="button" role="tab" class="tab-btn ${activeTab === tab.id ? 'active' : ''}" data-exam-tab="${tab.id}">
          ${tab.label}
        </button>
      `).join('')}
    </div>

    <div id="exam-tab-panel">${tabContent}</div>
  `;
}

export function bindExamSetupEvents(container, state) {
  container.querySelectorAll('[data-exam-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      appStore.setState({ examTab: btn.getAttribute('data-exam-tab') });
    });
  });

  const panel = container.querySelector('#exam-tab-panel');
  const rerenderTab = () => {
    const host = container.closest('.page-content') || container;
    const latestState = appStore.getState();
    host.innerHTML = renderExamSetupPage(latestState);
    bindExamSetupEvents(host, latestState);
  };

  switch (state.examTab) {
    case 'jadwal-ujian':
      bindSchedulesTabEvents(panel, state);
      break;
    case 'jadwal-pengawas':
      bindSupervisorsTabEvents(panel, state);
      break;
    case 'daftar-hadir':
      bindAttendanceTabEvents(panel, state, rerenderTab);
      break;
    case 'daftar-hadir-pengawas':
      bindSupervisorAttendanceTabEvents(panel, state, rerenderTab);
      break;
    case 'berita-acara':
      bindMinutesTabEvents(panel, state, rerenderTab);
      break;
    case 'tata-tertib':
    default:
      bindRulesTabEvents(panel, state, rerenderTab);
      break;
  }
}
