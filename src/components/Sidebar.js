/**
 * Sidebar.js
 * Sidebar navigasi utama halaman Admin dengan sanitasi logo dan label jenjang resmi.
 */

import { escapeHtml } from '../utils/dom.js';
import { APP_CONFIG } from '../config/app.config.js';
import { getJenjangConfig } from '../config/jenjang.config.js';
import { safeImageAttr } from '../utils/validators.js';

export const ADMIN_MENUS = [
  {
    id: 'dashboard',
    label: 'Dasbor',
    icon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>`
  },
  {
    id: 'kelola-siswa',
    label: 'Kelola Siswa',
    icon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`
  },
  {
    id: 'cetak-kartu',
    label: 'Kartu & Nomor',
    icon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="7" y1="15" x2="13" y2="15"/></svg>`
  },
  {
    id: 'atur-ujian',
    label: 'Atur Ujian',
    icon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></svg>`
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    icon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`
  }
];

export function renderSidebar(state, isOpenMobile) {
  const { settings, assets, currentRoute, user, mode } = state;
  const jenjangCfg = getJenjangConfig(settings.jenjang);
  const logoSrc = safeImageAttr(assets?.logoSekolah);

  const logoHtml = logoSrc
    ? `<img src="${escapeHtml(logoSrc)}" alt="Logo Sekolah" style="width:100%;height:100%;object-fit:contain;" />`
    : `<span style="font-weight:800;font-size:15px;color:var(--theme-primary);">SU</span>`;

  return `
    ${isOpenMobile ? '<div class="sidebar-backdrop" data-close-sidebar></div>' : ''}
    <aside class="sidebar ${isOpenMobile ? 'open' : ''}">
      <div class="sidebar-brand">
        <div class="logo-chip" style="width:40px;height:40px;flex-shrink:0;">${logoHtml}</div>
        <div style="min-width:0;">
          <div class="sidebar-brand-title">${escapeHtml(APP_CONFIG.APP_NAME)}</div>
          <div class="sidebar-brand-sub">${escapeHtml(jenjangCfg.shortLabel)} • ${escapeHtml(settings.tahunAjaran || '')}</div>
        </div>
      </div>

      <nav class="sidebar-nav" aria-label="Menu Admin">
        <div class="sidebar-section-label">Menu Utama</div>
        ${ADMIN_MENUS.map(item => `
          <button type="button" class="nav-item ${currentRoute === item.id ? 'active' : ''}" data-nav="${item.id}">
            ${item.icon}
            <span>${escapeHtml(item.label)}</span>
          </button>
        `).join('')}
      </nav>

      <div class="sidebar-footer">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;gap:8px;">
          <div style="min-width:0;">
            <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(user?.name || 'Admin')}</div>
            <div style="font-size:11px;color:rgba(255,255,255,0.7);">${escapeHtml(user?.role || 'Panitia')} &bull; ${mode === 'gas' ? 'Basis Data Daring' : 'Simulasi Lokal'}</div>
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" style="width:100%;background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.22);" data-action="logout">
          Keluar
        </button>
      </div>
    </aside>
  `;
}
