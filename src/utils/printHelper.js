/**
 * printHelper.js
 * Utilitas cetak presisi untuk Kartu Ujian & Dokumen Administrasi Ujian (Kop Sekolah).
 * Menunggu seluruh gambar (logo, foto, background) selesai didekode sebelum memanggil window.print().
 */

import { escapeHtml } from './dom.js';
import { safeImageAttr } from './validators.js';

export function renderKopSurat(settings, assets) {
  const instansiSrc = safeImageAttr(assets?.logoInstansi);
  const sekolahSrc = safeImageAttr(assets?.logoSekolah);

  const logoLeft = instansiSrc
    ? `<img src="${escapeHtml(instansiSrc)}" alt="Logo Instansi" class="print-kop-logo" />`
    : `<div class="print-kop-logo" style="border:1px dashed #cbd5e1;display:flex;align-items:center;justify-content:center;font-size:8pt;color:#94a3b8;">Logo</div>`;

  const logoRight = sekolahSrc
    ? `<img src="${escapeHtml(sekolahSrc)}" alt="Logo Sekolah" class="print-kop-logo" />`
    : `<div class="print-kop-logo" style="border:1px dashed #cbd5e1;display:flex;align-items:center;justify-content:center;font-size:8pt;color:#94a3b8;">Logo</div>`;

  return `
    <div class="print-kop">
      ${logoLeft}
      <div class="print-kop-center">
        <div style="font-size:10pt;font-weight:700;text-transform:uppercase;">${escapeHtml(settings.namaInstansi || '')}</div>
        <div style="font-size:14pt;font-weight:800;text-transform:uppercase;margin:2px 0;">${escapeHtml(settings.namaSekolah || '')}</div>
        <div style="font-size:8.5pt;color:#334155;">
          ${escapeHtml(settings.alamat || '')}${settings.kota ? `, ${escapeHtml(settings.kota)}` : ''}
          ${settings.telepon ? ` • Telp: ${escapeHtml(settings.telepon)}` : ''}
          ${settings.website ? ` • ${escapeHtml(settings.website)}` : ''}
        </div>
      </div>
      ${logoRight}
    </div>
  `;
}

export async function triggerPrintHtml(htmlContent) {
  const printRoot = document.getElementById('print-root');
  if (!printRoot) return;
  printRoot.innerHTML = htmlContent;

  const images = [...printRoot.querySelectorAll('img')];
  if (images.length > 0) {
    const waitAll = Promise.all(images.map(img => {
      if (img.complete) return Promise.resolve();
      if (typeof img.decode === 'function') {
        return img.decode().catch(() => {});
      }
      return new Promise(resolve => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    }));
    const timeout = new Promise(resolve => setTimeout(resolve, 1200));
    await Promise.race([waitAll, timeout]);
  }

  setTimeout(() => {
    window.print();
  }, 60);
}
