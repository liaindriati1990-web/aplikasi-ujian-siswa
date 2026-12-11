/**
 * SchoolSettingsTab.js — Tab 1 Pengaturan: Identitas Sekolah (SD/MI, SMP/MTs, SLTA) & Koneksi Apps Script
 * Mendukung mode Read-Only untuk Operator/Panitia, dan membatasi konfigurasi URL Database khusus Super Admin.
 */

import { escapeHtml, resolveSignerTitle } from '../../utils/dom.js';
import { JENJANG_LIST } from '../../config/jenjang.config.js';
import { settingsService } from '../../services/settingsService.js';
import { authService } from '../../services/authService.js';
import { testGasConnection } from '../../services/apiClient.js';
import { appStore } from '../../store/appStore.js';
import { isValidGasWebAppUrl, canManageSettings, canManageUsers } from '../../utils/validators.js';
import { showToast } from '../../components/Toast.js';

export function renderSchoolSettingsTab(state) {
  const { settings, gasUrl, mode, user } = state;
  const editable = canManageSettings(user);
  const isSuperAdmin = canManageUsers(user);
  const roAttr = editable ? '' : 'disabled';

  return `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Identitas Sekolah &amp; Jenjang Pendidikan</div>
            <div class="panel-subtitle">Menyesuaikan jenjang SD/MI, SMP/MTs, serta SLTA (SMA/MA dan SMK/MAK).</div>
          </div>
          ${editable ? `<button type="button" class="btn btn-primary btn-sm" id="save-school-btn">Simpan Pengaturan Sekolah</button>` : `<span class="badge badge-neutral">Hanya Baca</span>`}
        </div>

        <div class="panel-body">
          <form id="school-settings-form" class="form-grid">
            <div class="form-group">
              <label class="form-label">Jenjang Pendidikan</label>
              <select name="jenjang" class="form-control" ${roAttr}>
                ${JENJANG_LIST.map(j => `<option value="${j.id}" ${settings.jenjang === j.id ? 'selected' : ''}>${escapeHtml(j.label)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">NPSN / Kode Sekolah</label>
              <input name="npsn" class="form-control" value="${escapeHtml(settings.npsn || '')}" ${roAttr} />
            </div>

            <div class="form-group">
              <label class="form-label">Nama Instansi / Dinas / Yayasan (Baris Atas Kop)</label>
              <input name="namaInstansi" class="form-control" value="${escapeHtml(settings.namaInstansi || '')}" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">Nama Sekolah / Madrasah *</label>
              <input name="namaSekolah" class="form-control" value="${escapeHtml(settings.namaSekolah || '')}" required ${roAttr} />
            </div>

            <div class="form-group form-full">
              <label class="form-label">Alamat Lengkap</label>
              <input name="alamat" class="form-control" value="${escapeHtml(settings.alamat || '')}" ${roAttr} />
            </div>

            <div class="form-group">
              <label class="form-label">Kota / Kabupaten</label>
              <input name="kota" class="form-control" value="${escapeHtml(settings.kota || '')}" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">Telepon</label>
              <input name="telepon" class="form-control" value="${escapeHtml(settings.telepon || '')}" ${roAttr} />
            </div>

            <div class="form-group">
              <label class="form-label">Pos-el Panitia / Sekolah</label>
              <input name="email" type="email" class="form-control" value="${escapeHtml(settings.email || '')}" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">Situs Web</label>
              <input name="website" class="form-control" value="${escapeHtml(settings.website || '')}" ${roAttr} />
            </div>

            <div class="form-full" style="border-top:1px solid var(--border-color);padding-top:12px;margin-top:4px;">
              <strong style="font-size:14px;">Pengaturan Kartu &amp; Penyelenggaraan Ujian</strong>
            </div>

            <div class="form-group">
              <label class="form-label">Judul Kepala Kartu</label>
              <input name="judulKartu" class="form-control" value="${escapeHtml(settings.judulKartu || 'KARTU PESERTA UJIAN')}" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">Nama Kegiatan Ujian</label>
              <input name="namaUjian" class="form-control" value="${escapeHtml(settings.namaUjian || '')}" ${roAttr} />
            </div>

            <div class="form-group">
              <label class="form-label">Tahun Pelajaran</label>
              <input name="tahunAjaran" class="form-control" value="${escapeHtml(settings.tahunAjaran || '')}" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">Tanggal Cetak / Berlaku Kartu</label>
              <input name="tanggalCetak" class="form-control" value="${escapeHtml(settings.tanggalCetak || '')}" ${roAttr} />
            </div>

            <div class="form-group">
              <label class="form-label">Nama Ketua Panitia / Penandatangan</label>
              <input name="kepalaSekolah" class="form-control" value="${escapeHtml(settings.kepalaSekolah || '')}" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">NIP / NIY Penandatangan</label>
              <input name="nipKepala" class="form-control" value="${escapeHtml(settings.nipKepala || '')}" ${roAttr} />
            </div>

            <div class="form-group">
              <label class="form-label">Jabatan Penandatangan</label>
              <input name="jabatanPenandatangan" class="form-control" value="${escapeHtml(resolveSignerTitle(settings))}" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">Isi Sisi Belakang Kartu</label>
              <select name="cardBackMode" class="form-control" ${roAttr}>
                <option value="rules" ${settings.cardBackMode === 'rules' ? 'selected' : ''}>Tata Tertib Ujian</option>
                <option value="schedule" ${settings.cardBackMode === 'schedule' ? 'selected' : ''}>Jadwal Ujian Ringkas</option>
                <option value="both" ${settings.cardBackMode === 'both' ? 'selected' : ''}>Tata Tertib dan Jadwal Ringkas</option>
              </select>
            </div>

            <div class="form-group">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input type="checkbox" name="showPhotoOnCard" ${String(settings.showPhotoOnCard) !== 'false' ? 'checked' : ''} ${roAttr} />
                <span>Tampilkan bingkai pas foto pada kartu depan</span>
              </label>
            </div>
            <div class="form-group">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input type="checkbox" name="showQrOnCard" ${String(settings.showQrOnCard) !== 'false' ? 'checked' : ''} ${roAttr} />
                <span>Tampilkan kode QR pada kartu depan</span>
              </label>
            </div>
          </form>
        </div>
      </div>

      ${isSuperAdmin ? `
        <div class="panel">
          <div class="panel-header">
            <div>
              <div class="panel-title">Koneksi Peladen Google Apps Script &amp; Spreadsheet</div>
              <div class="panel-subtitle">Khusus Super Admin &bull; Status: <strong>${mode === 'gas' ? 'Terhubung ke Google Apps Script' : 'Mode Simulasi Lokal'}</strong></div>
            </div>
            <span class="badge ${mode === 'gas' ? 'badge-success' : 'badge-warning'}">${mode === 'gas' ? 'Terhubung' : 'Simulasi Lokal'}</span>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:12px;">
            <div class="form-group">
              <label class="form-label">URL Web App Google Apps Script (berakhiran /exec)</label>
              <input id="gas-url-input" type="url" class="form-control" value="${escapeHtml(gasUrl)}" placeholder="https://script.google.com/macros/s/AKfycb.../exec" />
              <span class="form-hint">Kosongkan apabila ingin menjalankan aplikasi dalam mode simulasi lokal.</span>
            </div>
            <div class="toolbar-group">
              <button type="button" class="btn btn-secondary btn-sm" id="gas-test-btn">Uji Koneksi</button>
              <button type="button" class="btn btn-primary btn-sm" id="gas-apply-btn">Simpan &amp; Terapkan URL</button>
              ${mode === 'gas' ? `<button type="button" class="btn btn-soft btn-sm" id="gas-init-db-btn">Inisialisasi Lembar Basis Data</button>` : ''}
            </div>
            <div id="gas-status-text" style="font-size:12.5px;"></div>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

export function bindSchoolSettingsTabEvents(container, state) {
  const editable = canManageSettings(state?.user);
  const isSuperAdmin = canManageUsers(state?.user);
  const form = container.querySelector('#school-settings-form');

  const saveBtn = container.querySelector('#save-school-btn');
  if (editable && saveBtn) {
    saveBtn.addEventListener('click', async () => {
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const payload = Object.fromEntries(fd.entries());
      payload.showPhotoOnCard = form.querySelector('[name="showPhotoOnCard"]').checked ? 'true' : 'false';
      payload.showQrOnCard = form.querySelector('[name="showQrOnCard"]').checked ? 'true' : 'false';

      try {
        await settingsService.saveSettings(payload);
        showToast('Pengaturan sekolah berhasil disimpan.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  if (!isSuperAdmin) return;

  const gasInput = container.querySelector('#gas-url-input');
  const gasStatus = container.querySelector('#gas-status-text');

  container.querySelector('#gas-test-btn').addEventListener('click', async () => {
    const url = gasInput.value.trim();
    if (!url || !isValidGasWebAppUrl(url)) {
      gasStatus.innerHTML = `<span style="color:var(--danger);">Masukkan URL Web App Apps Script yang valid (https://script.google.com/macros/s/.../exec).</span>`;
      return;
    }
    gasStatus.textContent = 'Menghubungi server Apps Script...';
    try {
      const res = await testGasConnection(url);
      gasStatus.innerHTML = `<span style="color:var(--success);font-weight:700;">Koneksi berhasil! Terhubung ke ${escapeHtml(res.app || 'Apps Script')}.</span>`;
    } catch (err) {
      gasStatus.innerHTML = `<span style="color:var(--danger);">${escapeHtml(err.message)}</span>`;
    }
  });

  container.querySelector('#gas-apply-btn').addEventListener('click', async () => {
    const url = gasInput.value.trim();
    if (!isValidGasWebAppUrl(url)) {
      gasStatus.innerHTML = `<span style="color:var(--danger);">URL tidak valid. Harus diawali https://script.google.com/macros/s/ dan diakhiri /exec.</span>`;
      return;
    }
    const prevUrl = appStore.getState().gasUrl;
    if (url !== prevUrl) {
      await authService.logout();
    }
    appStore.setGasUrl(url);
    showToast(url ? 'URL Apps Script diterapkan. Silakan login kembali ke server yang baru.' : 'Beralih ke Mode Demo Lokal.', 'success');
  });

  const initBtn = container.querySelector('#gas-init-db-btn');
  if (initBtn) {
    initBtn.addEventListener('click', async () => {
      try {
        const res = await settingsService.setupRemoteDatabase();
        showToast('Seluruh sheet Spreadsheet berhasil diinisialisasi!', 'success');
        const safeSheetUrl = String(res?.spreadsheetUrl || '');
        if (/^https:\/\/docs\.google\.com\/spreadsheets\//.test(safeSheetUrl)) {
          gasStatus.innerHTML = `<span style="color:var(--success);">Spreadsheet siap: <a href="${escapeHtml(safeSheetUrl)}" target="_blank" rel="noopener noreferrer">Buka Google Spreadsheet</a></span>`;
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
}
