/**
 * apiClient.js
 * Layer transport antara Frontend GitHub Pages dan Backend Google Apps Script (plus fallback Mode Demo).
 */

import { appStore } from '../store/appStore.js';
import { runDemoAction } from './demoEngine.js';

export async function callGasRaw(gasUrl, action, payload = {}, token = '', timeoutMs = 45000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let response;
  try {
    response = await fetch(gasUrl, {
      method: 'POST',
      redirect: 'follow',
      signal: controller ? controller.signal : undefined,
      headers: {
        // Menggunakan text/plain agar Google Apps Script tidak terkena CORS preflight OPTIONS
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({ action, token, payload })
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Koneksi ke Google Apps Script melebihi batas waktu (timeout). Periksa jaringan lalu coba lagi.');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`Gagal menghubungi server Apps Script (HTTP ${response.status}).`);
  }

  const rawText = await response.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error('Respon server Apps Script bukan JSON valid. Pastikan Web App sudah di-deploy dengan akses "Anyone".');
  }

  if (!json || json.ok !== true) {
    const errMsg = (json && json.error) ? json.error : 'Respon Apps Script tidak valid.';
    if (errMsg.startsWith('UNAUTHORIZED:')) {
      appStore.setAuth('', null);
    }
    throw new Error(errMsg);
  }
  return json.data;
}

export async function apiRequest(action, payload = {}) {
  const { gasUrl, token } = appStore.getState();

  if (!gasUrl) {
    return runDemoAction(action, payload, token);
  }

  return callGasRaw(gasUrl, action, payload, token);
}

export async function testGasConnection(url) {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) {
    throw new Error('Masukkan URL Web App Google Apps Script terlebih dahulu.');
  }
  return callGasRaw(cleanUrl, 'ping', {});
}
