/**
 * main.js
 * Entry point frontend SiapUjian dengan indikator pemuatan (loading state) saat bootstrap awal.
 */

import { appStore, applyThemeToDocument } from './store/appStore.js';
import { authService } from './services/authService.js';
import { renderLandingPage, bindLandingEvents } from './pages/LandingPage.js';
import { renderAdminLayout, bindAdminEvents } from './pages/AdminLayout.js';
import { showToast } from './components/Toast.js';

const appRoot = document.getElementById('app');

function renderApp(state) {
  if (!appRoot) return;
  applyThemeToDocument(state.settings?.themeId, state.settings?.landingOverlayOpacity);

  if (!state.token || !state.user) {
    appRoot.innerHTML = renderLandingPage(state);
    bindLandingEvents(appRoot, async () => {
      appStore.setState({ loading: true });
      try {
        await authService.loadAdminBootstrap();
      } finally {
        appStore.setState({ loading: false });
      }
    });
    return;
  }

  appRoot.innerHTML = renderAdminLayout(state);
  bindAdminEvents(appRoot, state);
}

async function bootstrap() {
  appStore.subscribe(renderApp);
  const current = appStore.getState();

  if (current.token && current.user) {
    appStore.setState({ loading: true });
  } else {
    renderApp(current);
  }

  try {
    if (current.token && current.user) {
      await authService.loadAdminBootstrap();
    } else {
      await authService.loadPublicBootstrap();
    }
  } catch (err) {
    if (current.token) {
      appStore.setAuth('', null);
    }
    showToast(`Koneksi awal: ${err.message}`, 'warning');
  } finally {
    if (appStore.getState().loading) {
      appStore.setState({ loading: false });
    }
  }
}

bootstrap();
