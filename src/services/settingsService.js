/**
 * settingsService.js
 * Layanan Pengaturan Sekolah, Tema Gradien, dan Upload Asset Gambar (Logo & Background).
 */

import { apiRequest } from './apiClient.js';
import { appStore } from '../store/appStore.js';

export const settingsService = {
  async saveSettings(partialSettings) {
    const saved = await apiRequest('saveSettings', partialSettings);
    appStore.setState({ settings: { ...appStore.getState().settings, ...saved } });
    return saved;
  },

  async saveAsset(assetKey, dataUrl) {
    const assets = await apiRequest('saveAsset', { assetKey, dataUrl });
    appStore.setState({ assets: { ...appStore.getState().assets, ...assets } });
    return assets;
  },

  async setupRemoteDatabase() {
    return apiRequest('setupDatabase', {});
  }
};
