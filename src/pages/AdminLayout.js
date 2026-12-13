/**
 * AdminLayout.js
 * Shell halaman Admin (Sidebar + Topbar + Indikator Loading + Area Konten Router).
 */

import { escapeHtml } from '../utils/dom.js';
import { appStore } from '../store/appStore.js';
import { authService } from '../services/authService.js';
import { renderSidebar, ADMIN_MENUS } from '../components/Sidebar.js';
import { renderDashboardPage, bindDashboardEvents } from './DashboardPage.js';
import { renderStudentsPage, bindStudentsEvents } from './StudentsPage.js';
import { renderPrintCardsPage, bindPrintCardsEvents } from './PrintCardsPage.js';
import { renderExamSetupPage, bindExamSetupEvents } from './ExamSetupPage.js';
import { renderSettingsPage, bindSettingsEvents } from './SettingsPage.js';
import { showToast } from '../components/Toast.js';

let mobileSidebarOpen = false;

export function renderAdminLayout(state) {
  const activeMenu = ADMIN_MENUS.find(m => m.id === state.currentRoute) || ADMIN_MENUS[0];

  let pageHtml = '';
  if (state.loading && !state.bootstrapped) {
    pageHtml = `
      <div class="panel" style="padding:48px 24px;text-align:center;">
        <div style="font-weight:800;font-size:16px;margin-bottom:6px;">Memuat Data Administrasi Ujian...</div>
        <div style="font-size:13px;color:var(--text-muted);">Menghubungkan ke penyimpanan sekolah dan menyinkronkan data peserta.</div>
      </div>
    `;
  } else {
    switch (state.currentRoute) {
      case 'kelola-siswa':
        pageHtml = renderStudentsPage(state);
        break;
      case 'cetak-kartu':
        pageHtml = renderPrintCardsPage(state);
        break;
      case 'atur-ujian':
        pageHtml = renderExamSetupPage(state);
        break;
      case 'pengaturan':
        pageHtml = renderSettingsPage(state);
        break;
      case 'dashboard':
      default:
        pageHtml = renderDashboardPage(state);
        break;
    }
  }

  return `
    <div class="admin-shell">
      ${renderSidebar(state, mobileSidebarOpen)}

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="btn btn-secondary btn-icon mobile-menu-btn" id="open-mobile-sidebar" aria-label="Buka Menu">
              ☰
            </button>
            <div>
              <div style="font-weight:800;font-size:15px;">${escapeHtml(activeMenu.label)}</div>
              <div style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(state.settings.namaSekolah || '')}</div>
            </div>
          </div>

          <div class="topbar-right">
            <span class="badge badge-theme">${escapeHtml(state.user?.role || 'Panitia')}</span>
            <span class="badge ${state.mode === 'gas' ? 'badge-success' : 'badge-warning'}">
              ${state.mode === 'gas' ? 'Basis Data Spreadsheet' : 'Mode Simulasi Lokal'}
            </span>
            <button type="button" class="btn btn-soft btn-sm" id="topbar-refresh-btn" title="Muat ulang data terbaru dari basis data">Muat Ulang Data</button>
          </div>
        </header>

        <main class="page-content">
          ${pageHtml}
        </main>
      </div>
    </div>
  `;
}

export function bindAdminEvents(container, state) {
  const openBtn = container.querySelector('#open-mobile-sidebar');
  if (openBtn) {
    openBtn.addEventListener('click', () => {
      mobileSidebarOpen = true;
      appStore.setState({});
    });
  }

  const closeBackdrop = container.querySelector('[data-close-sidebar]');
  if (closeBackdrop) {
    closeBackdrop.addEventListener('click', () => {
      mobileSidebarOpen = false;
      appStore.setState({});
    });
  }

  container.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => {
      mobileSidebarOpen = false;
      appStore.setRoute(btn.getAttribute('data-nav'));
    });
  });

  const logoutBtn = container.querySelector('[data-action="logout"]');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await authService.logout();
      showToast('Anda telah keluar dari panel admin.', 'info');
    });
  }

  const refreshBtn = container.querySelector('#topbar-refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      refreshBtn.disabled = true;
      refreshBtn.textContent = 'Memuat...';
      try {
        await authService.loadAdminBootstrap();
        showToast('Data terbaru berhasil dimuat.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        refreshBtn.disabled = false;
        refreshBtn.textContent = 'Muat Ulang Data';
      }
    });
  }

  if (state.loading && !state.bootstrapped) return;

  const pageHost = container.querySelector('.page-content');
  switch (state.currentRoute) {
    case 'kelola-siswa':
      bindStudentsEvents(pageHost, state);
      break;
    case 'cetak-kartu':
      bindPrintCardsEvents(pageHost, state);
      break;
    case 'atur-ujian':
      bindExamSetupEvents(pageHost, state);
      break;
    case 'pengaturan':
      bindSettingsEvents(pageHost, state);
      break;
    case 'dashboard':
    default:
      bindDashboardEvents(pageHost, state);
      break;
  }
}
