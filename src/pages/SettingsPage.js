/**
 * SettingsPage.js
 * Menu Pengaturan dengan visibilitas Tab berbasis RBAC:
 * - Super Admin: Pengaturan Sekolah (+ Koneksi DB), Tema & Logo, Kelola Akun
 * - Admin: Pengaturan Sekolah, Tema & Logo, Akun Saya
 * - Operator / Panitia: Info Sekolah (Read-only), Akun Saya (Ubah Password)
 */

import { appStore } from '../store/appStore.js';
import { canManageSettings, canManageUsers } from '../utils/validators.js';
import { renderSchoolSettingsTab, bindSchoolSettingsTabEvents } from './settings/SchoolSettingsTab.js';
import { renderThemeLogoTab, bindThemeLogoTabEvents } from './settings/ThemeLogoTab.js';
import { renderAccountsTab, bindAccountsTabEvents } from './settings/AccountsTab.js';

function getVisibleTabs(user) {
  const tabs = [
    { id: 'sekolah', label: canManageSettings(user) ? 'Pengaturan Sekolah' : 'Identitas Sekolah' }
  ];
  if (canManageSettings(user)) {
    tabs.push({ id: 'tema-logo', label: 'Tema & Logo' });
  }
  tabs.push({ id: 'kelola-akun', label: canManageUsers(user) ? 'Kelola Akun' : 'Akun Saya' });
  return tabs;
}

export function renderSettingsPage(state) {
  const tabs = getVisibleTabs(state.user);
  let activeTab = state.settingsTab || 'sekolah';
  if (!tabs.some(t => t.id === activeTab)) {
    activeTab = tabs[0].id;
  }

  let tabHtml = '';
  if (activeTab === 'tema-logo' && canManageSettings(state.user)) tabHtml = renderThemeLogoTab(state);
  else if (activeTab === 'kelola-akun') tabHtml = renderAccountsTab(state);
  else tabHtml = renderSchoolSettingsTab(state);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Pengaturan Aplikasi</h1>
        <p class="page-desc">Identitas sekolah &amp; jenjang (SD/MI, SMP/MTs, SLTA), kustomisasi tema/logo kartu, serta keamanan akun.</p>
      </div>
    </div>

    <div class="tabs-bar" role="tablist">
      ${tabs.map(tab => `
        <button type="button" role="tab" class="tab-btn ${activeTab === tab.id ? 'active' : ''}" data-settings-tab="${tab.id}">
          ${tab.label}
        </button>
      `).join('')}
    </div>

    <div id="settings-tab-panel">${tabHtml}</div>
  `;
}

export function bindSettingsEvents(container, state) {
  const tabs = getVisibleTabs(state.user);
  let activeTab = state.settingsTab || 'sekolah';
  if (!tabs.some(t => t.id === activeTab)) {
    activeTab = tabs[0].id;
  }

  container.querySelectorAll('[data-settings-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      appStore.setState({ settingsTab: btn.getAttribute('data-settings-tab') });
    });
  });

  const panel = container.querySelector('#settings-tab-panel');
  if (activeTab === 'tema-logo' && canManageSettings(state.user)) bindThemeLogoTabEvents(panel, state);
  else if (activeTab === 'kelola-akun') bindAccountsTabEvents(panel, state);
  else bindSchoolSettingsTabEvents(panel, state);
}
