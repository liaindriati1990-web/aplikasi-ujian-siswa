/**
 * Toast.js
 * Komponen notifikasi toast ringan dan tidak mengganggu.
 */

import { escapeHtml } from '../utils/dom.js';

export function showToast(message, type = 'info', duration = 3400) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button type="button" aria-label="Tutup" style="background:none;border:none;color:#fff;cursor:pointer;font-size:16px;line-height:1;">&times;</button>
  `;

  const closeBtn = toast.querySelector('button');
  const remove = () => {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  };
  closeBtn.addEventListener('click', remove);

  root.appendChild(toast);
  if (duration > 0) {
    setTimeout(remove, duration);
  }
}
