/**
 * ThemeLogoTab.js — Tab 2 Pengaturan: Tema Gradien & Upload Logo/Background dengan Sanitasi Gambar Aman
 */

import { escapeHtml } from '../../utils/dom.js';
import { APP_CONFIG } from '../../config/app.config.js';
import { GRADIENT_THEMES } from '../../config/themes.config.js';
import { settingsService } from '../../services/settingsService.js';
import { openImageCropperModal } from '../../components/ImageCropperModal.js';
import { safeImageAttr } from '../../utils/validators.js';
import { showToast } from '../../components/Toast.js';

const ASSET_SLOTS = [
  {
    key: 'logoInstansi',
    title: 'Logo Instansi / Dinas / Yayasan',
    badge: 'Rasio 1 : 1',
    desc: 'Ditampilkan pada kop kartu ujian sisi kiri, halaman utama, dan dokumen cetak.',
    previewClass: 'asset-preview-square',
    specKey: 'logoInstansi'
  },
  {
    key: 'logoSekolah',
    title: 'Logo Sekolah / Madrasah',
    badge: 'Rasio 1 : 1',
    desc: 'Ditampilkan pada kop kartu ujian sisi kanan, bilah menu, dan halaman utama.',
    previewClass: 'asset-preview-square',
    specKey: 'logoSekolah'
  },
  {
    key: 'cardBgFront',
    title: 'Latar Belakang Kartu Ujian Depan',
    badge: 'Lanskap 8,5 cm × 5,5 cm',
    desc: 'Rasio terkunci 8,5 cm × 5,5 cm untuk latar kartu peserta sisi depan.',
    previewClass: 'asset-preview-card',
    specKey: 'cardBgFront'
  },
  {
    key: 'cardBgBack',
    title: 'Latar Belakang Kartu Ujian Belakang',
    badge: 'Lanskap 8,5 cm × 5,5 cm',
    desc: 'Rasio terkunci 8,5 cm × 5,5 cm untuk latar sisi belakang kartu.',
    previewClass: 'asset-preview-card',
    specKey: 'cardBgBack'
  },
  {
    key: 'landingBg',
    title: 'Latar Belakang Halaman Utama',
    badge: 'Layar Lebar 16 : 9',
    desc: 'Gambar latar belakang halaman utama dengan lapisan warna tema.',
    previewClass: 'asset-preview-landing',
    specKey: 'landingBg'
  }
];

export function renderThemeLogoTab(state) {
  const { settings, assets } = state;
  const activeTheme = settings.themeId || 'ocean-indigo';

  return `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Pilihan Warna Tema Aplikasi</div>
            <div class="panel-subtitle">Mengatur palet warna pada halaman utama, panel admin, pita kartu ujian, dan dokumen.</div>
          </div>
        </div>
        <div class="panel-body">
          <div class="theme-cards-grid">
            ${GRADIENT_THEMES.map(theme => `
              <button type="button" class="theme-option-card ${activeTheme === theme.id ? 'selected' : ''}" data-select-theme="${escapeHtml(theme.id)}">
                <div class="theme-swatch" style="background:${escapeHtml(theme.gradientCss)};">
                  <span>${escapeHtml(theme.name)}</span>
                  ${activeTheme === theme.id ? '<span class="badge" style="background:rgba(255,255,255,0.25);color:#fff;">Aktif</span>' : ''}
                </div>
                <div style="font-weight:700;font-size:14px;color:var(--text-main);">${escapeHtml(theme.name)}</div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${escapeHtml(theme.subtitle)}</div>
              </button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Unggah dan Sesuaikan Logo serta Latar Belakang</div>
            <div class="panel-subtitle">Setiap gambar dipotong sesuai rasio sebelum disimpan ke basis data sekolah.</div>
          </div>
        </div>
        <div class="panel-body">
          <div class="assets-upload-grid">
            ${ASSET_SLOTS.map(slot => {
              const imgUrl = safeImageAttr(assets?.[slot.key]);
              return `
                <div class="asset-card">
                  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
                    <div>
                      <div style="font-weight:700;font-size:14px;">${escapeHtml(slot.title)}</div>
                      <div style="font-size:12px;color:var(--text-muted);">${escapeHtml(slot.desc)}</div>
                    </div>
                    <span class="badge badge-theme" style="flex-shrink:0;">${escapeHtml(slot.badge)}</span>
                  </div>

                  <div class="asset-preview-frame ${slot.previewClass}">
                    ${imgUrl
                      ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(slot.title)}" style="width:100%;height:100%;object-fit:${slot.previewClass === 'asset-preview-square' ? 'contain' : 'cover'};" />`
                      : `<span style="font-size:12px;color:var(--text-muted);padding:12px;text-align:center;">Belum ada gambar</span>`}
                  </div>

                  <div class="toolbar-group">
                    <button type="button" class="btn btn-primary btn-sm asset-upload-btn" data-asset-key="${slot.key}" data-spec-key="${slot.specKey}">
                      Unggah &amp; Potong
                    </button>
                    ${imgUrl ? `
                      <button type="button" class="btn btn-ghost btn-sm asset-clear-btn" data-asset-key="${slot.key}" style="color:var(--danger);">
                        Hapus Gambar
                      </button>
                    ` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Pengaturan Tampilan Halaman Utama</div>
            <div class="panel-subtitle">Atur teks sambutan serta tingkat transparansi lapisan warna di atas gambar latar halaman utama.</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="save-landing-appearance-btn">Simpan Tampilan</button>
        </div>
        <div class="panel-body">
          <form id="landing-appearance-form" class="form-grid">
            <div class="form-group form-full">
              <label class="form-label">Judul Utama Halaman Utama</label>
              <input name="landingHeadline" class="form-control" value="${escapeHtml(settings.landingHeadline || '')}" />
            </div>
            <div class="form-group form-full">
              <label class="form-label">Subjudul Halaman Utama</label>
              <textarea name="landingSubtitle" rows="2" class="form-control">${escapeHtml(settings.landingSubtitle || '')}</textarea>
            </div>
            <div class="form-group form-full">
              <label class="form-label">Kepekatan Lapisan Warna Latar (<span id="overlay-val-label">${Math.round(Number(settings.landingOverlayOpacity || 0.72) * 100)}%</span>)</label>
              <input name="landingOverlayOpacity" id="overlay-opacity-range" type="range" min="0.2" max="0.95" step="0.02" value="${escapeHtml(settings.landingOverlayOpacity || '0.72')}" />
            </div>
          </form>
        </div>
      </div>
    </div>
  `;
}

export function bindThemeLogoTabEvents(container) {
  container.querySelectorAll('[data-select-theme]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const themeId = btn.getAttribute('data-select-theme');
      try {
        await settingsService.saveSettings({ themeId });
        showToast('Tema warna gradien berhasil diterapkan.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('.asset-upload-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const assetKey = btn.getAttribute('data-asset-key');
      const specKey = btn.getAttribute('data-spec-key');
      const spec = APP_CONFIG.CROP_SPECS[specKey];

      openImageCropperModal({
        spec,
        onSave: async (dataUrl) => {
          try {
            await settingsService.saveAsset(assetKey, dataUrl);
            showToast('Gambar berhasil dipotong dan disimpan.', 'success');
          } catch (err) {
            showToast(err.message, 'error');
          }
        }
      });
    });
  });

  container.querySelectorAll('.asset-clear-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const assetKey = btn.getAttribute('data-asset-key');
      try {
        await settingsService.saveAsset(assetKey, '');
        showToast('Gambar dikembalikan ke pengaturan awal.', 'info');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  const range = container.querySelector('#overlay-opacity-range');
  const label = container.querySelector('#overlay-val-label');
  if (range && label) {
    range.addEventListener('input', () => {
      label.textContent = `${Math.round(Number(range.value) * 100)}%`;
    });
  }

  container.querySelector('#save-landing-appearance-btn').addEventListener('click', async () => {
    const form = container.querySelector('#landing-appearance-form');
    const payload = Object.fromEntries(new FormData(form).entries());
    try {
      await settingsService.saveSettings(payload);
      showToast('Tampilan halaman utama berhasil disimpan.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
