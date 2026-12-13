/**
 * authService.js
 * Layanan autentikasi login, logout, bootstrap admin, dan manajemen akun.
 */

import { apiRequest } from './apiClient.js';
import { appStore } from '../store/appStore.js';

export const authService = {
  async loadPublicBootstrap() {
    const data = await apiRequest('publicBootstrap');
    appStore.setState({
      settings: { ...appStore.getState().settings, ...(data.settings || {}) },
      assets: { ...appStore.getState().assets, ...(data.assets || {}) }
    });
    return data;
  },

  async login(username, password) {
    const result = await apiRequest('login', { username, password });
    appStore.setAuth(result.token, result.user);
    return result;
  },

  async logout() {
    try {
      await apiRequest('logout');
    } catch {
      // tetap bersihkan sesi lokal walau jaringan offline
    }
    appStore.setAuth('', null);
    appStore.setState({ bootstrapped: false });
  },

  async loadAdminBootstrap() {
    const data = await apiRequest('getAdminBootstrap');
    appStore.setState({
      user: data.user,
      settings: { ...appStore.getState().settings, ...(data.settings || {}) },
      assets: { ...appStore.getState().assets, ...(data.assets || {}) },
      students: data.students || [],
      exam: data.exam || appStore.getState().exam,
      examArchives: data.examArchives || [],
      users: data.users || [],
      bootstrapped: true
    });
    return data;
  },

  async saveUser(userPayload) {
    const users = await apiRequest('saveUser', userPayload);
    appStore.setState({ users });
    return users;
  },

  async deleteUser(id) {
    const users = await apiRequest('deleteUser', { id });
    appStore.setState({ users });
    return users;
  },

  async changeMyPassword(currentPassword, newPassword) {
    return apiRequest('changeMyPassword', { currentPassword, newPassword });
  }
};
